package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

var workerSem = make(chan struct{}, 3)

func acquireWorker(ctx context.Context) error {
	select {
	case workerSem <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func releaseWorker() {
	<-workerSem
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func findFFmpeg() string {
	if p := os.Getenv("FFMPEG_PATH"); p != "" {
		return p
	}
	return "ffmpeg"
}

func findFFprobe() string {
	if p := os.Getenv("FFPROBE_PATH"); p != "" {
		return p
	}
	return "ffprobe"
}

func buildWhatsAppExif(packname, author string) []byte {
	if packname == "" {
		packname = "ASTA"
	}
	if author == "" {
		author = "Alfredo Philia"
	}
	meta := map[string]any{
		"sticker-pack-id":        fmt.Sprintf("asta.%d", time.Now().UnixNano()),
		"sticker-pack-name":      packname,
		"sticker-pack-publisher": author,
		"emojis":                 []string{"✨"},
	}
	jsonBytes, _ := json.Marshal(meta)
	exifHeader := []byte{
		0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00,
		0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
		0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
	}
	binary.LittleEndian.PutUint32(exifHeader[14:18], uint32(len(jsonBytes)))
	return append(exifHeader, jsonBytes...)
}

type webpChunk struct {
	tag  string
	data []byte
}

func makeRiffChunk(tag string, payload []byte) []byte {
	var out bytes.Buffer
	out.WriteString(tag)
	var lenBuf [4]byte
	binary.LittleEndian.PutUint32(lenBuf[:], uint32(len(payload)))
	out.Write(lenBuf[:])
	out.Write(payload)
	if len(payload)%2 == 1 {
		out.WriteByte(0)
	}
	return out.Bytes()
}

func injectWebPExif(webp []byte, exif []byte) []byte {
	if len(webp) < 16 || string(webp[0:4]) != "RIFF" || string(webp[8:12]) != "WEBP" {
		return webp
	}

	var kept []webpChunk
	var vp8xIdx = -1
	var hasAnim, hasAlpha, hasIccp, hasXmp bool
	var width, height int

	pos := 12
	for pos+8 <= len(webp) {
		tag := string(webp[pos : pos+4])
		clen := int(binary.LittleEndian.Uint32(webp[pos+4 : pos+8]))
		dataStart := pos + 8
		dataEnd := dataStart + clen
		if dataEnd > len(webp) {
			dataEnd = len(webp)
		}
		data := append([]byte(nil), webp[dataStart:dataEnd]...)
		pos = dataStart + clen + (clen % 2)

		if tag == "EXIF" {
			continue
		}
		switch tag {
		case "VP8X":
			vp8xIdx = len(kept)
			if len(data) >= 10 {
				hasAlpha = (data[0] & 0x10) != 0
				hasAnim = (data[0] & 0x02) != 0
				width = 1 + int(data[4]) | (int(data[5]) << 8) | (int(data[6]) << 16)
				height = 1 + int(data[7]) | (int(data[8]) << 8) | (int(data[9]) << 16)
			}
		case "ANIM", "ANMF":
			hasAnim = true
		case "ALPH":
			hasAlpha = true
		case "ICCP":
			hasIccp = true
		case "XMP ":
			hasXmp = true
		case "VP8L":
			if len(data) >= 5 && data[0] == 0x2f {
				bits := binary.LittleEndian.Uint32(data[1:5])
				width = int(bits&0x3fff) + 1
				height = int((bits>>14)&0x3fff) + 1
				if ((bits >> 28) & 1) != 0 {
					hasAlpha = true
				}
			}
		case "VP8 ":
			if len(data) >= 10 && data[3] == 0x9d && data[4] == 0x01 && data[5] == 0x2a {
				width = int(binary.LittleEndian.Uint16(data[6:8]) & 0x3fff)
				height = int(binary.LittleEndian.Uint16(data[8:10]) & 0x3fff)
			}
		}
		kept = append(kept, webpChunk{tag: tag, data: data})
	}

	if vp8xIdx >= 0 && len(kept[vp8xIdx].data) >= 10 {
		kept[vp8xIdx].data[0] |= 0x08
		if hasAnim {
			kept[vp8xIdx].data[0] |= 0x02
		}
	} else {
		if width <= 0 || height <= 0 {
			return webp
		}
		vp8xData := make([]byte, 10)
		var flags byte = 0x08
		if hasAnim {
			flags |= 0x02
		}
		if hasXmp {
			flags |= 0x04
		}
		if hasAlpha {
			flags |= 0x10
		}
		if hasIccp {
			flags |= 0x20
		}
		vp8xData[0] = flags
		w := width - 1
		h := height - 1
		vp8xData[4] = byte(w & 0xff)
		vp8xData[5] = byte((w >> 8) & 0xff)
		vp8xData[6] = byte((w >> 16) & 0xff)
		vp8xData[7] = byte(h & 0xff)
		vp8xData[8] = byte((h >> 8) & 0xff)
		vp8xData[9] = byte((h >> 16) & 0xff)
		kept = append([]webpChunk{{tag: "VP8X", data: vp8xData}}, kept...)
	}

	var body bytes.Buffer
	body.WriteString("WEBP")
	for _, c := range kept {
		if c.tag == "VP8X" {
			body.Write(makeRiffChunk(c.tag, c.data))
		}
	}
	for _, c := range kept {
		if c.tag == "VP8X" || c.tag == "XMP " {
			continue
		}
		body.Write(makeRiffChunk(c.tag, c.data))
	}
	body.Write(makeRiffChunk("EXIF", exif))
	for _, c := range kept {
		if c.tag == "XMP " {
			body.Write(makeRiffChunk(c.tag, c.data))
		}
	}

	bodyBytes := body.Bytes()
	var out bytes.Buffer
	out.WriteString("RIFF")
	var sizeBuf [4]byte
	binary.LittleEndian.PutUint32(sizeBuf[:], uint32(len(bodyBytes)))
	out.Write(sizeBuf[:])
	out.Write(bodyBytes)
	return out.Bytes()
}

func handleStickerWebp(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var req struct {
		DataBase64 string `json:"dataBase64"`
		Packname   string `json:"packname"`
		Author     string `json:"author"`
		Animated   bool   `json:"animated"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 25<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	raw, err := base64.StdEncoding.DecodeString(req.DataBase64)
	if err != nil || len(raw) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid base64 payload"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	if err := acquireWorker(ctx); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "worker busy"})
		return
	}
	defer releaseWorker()

	tmpDir, err := os.MkdirTemp("", "lcy-stk-*")
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer os.RemoveAll(tmpDir)

	inExt := ".bin"
	if req.Animated {
		inExt = ".mp4"
	}
	inPath := filepath.Join(tmpDir, "input"+inExt)
	outPath := filepath.Join(tmpDir, "output.webp")
	if err := os.WriteFile(inPath, raw, 0600); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	args := []string{"-y", "-i", inPath}
	if req.Animated {
		args = append(args,
			"-vcodec", "libwebp",
			"-vf", "fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
			"-loop", "0", "-ss", "00:00:00", "-t", "00:00:08",
			"-preset", "default", "-an", "-vsync", "0", outPath,
		)
	} else {
		args = append(args,
			"-vcodec", "libwebp",
			"-vf", "format=rgba,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
			"-lossless", "0", "-q:v", "80", outPath,
		)
	}

	cmd := exec.CommandContext(ctx, findFFmpeg(), args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": fmt.Sprintf("ffmpeg failed: %v (%s)", err, stderr.String())})
		return
	}

	webpBytes, err := os.ReadFile(outPath)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	exif := buildWhatsAppExif(req.Packname, req.Author)
	finalWebp := injectWebPExif(webpBytes, exif)

	writeJSON(w, http.StatusOK, map[string]any{
		"webpBase64": base64.StdEncoding.EncodeToString(finalWebp),
		"bytes":      len(finalWebp),
	})
}

func handleAudioMp3(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var req struct {
		DataBase64 string `json:"dataBase64"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 40<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	raw, err := base64.StdEncoding.DecodeString(req.DataBase64)
	if err != nil || len(raw) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid base64 payload"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 55*time.Second)
	defer cancel()
	if err := acquireWorker(ctx); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "worker busy"})
		return
	}
	defer releaseWorker()

	tmpDir, err := os.MkdirTemp("", "lcy-mp3-*")
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer os.RemoveAll(tmpDir)

	inPath := filepath.Join(tmpDir, "input.bin")
	outPath := filepath.Join(tmpDir, "output.mp3")
	if err := os.WriteFile(inPath, raw, 0600); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	cmd := exec.CommandContext(ctx, findFFmpeg(), "-y", "-i", inPath, "-vn", "-acodec", "libmp3lame", "-q:a", "2", outPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": fmt.Sprintf("ffmpeg failed: %v (%s)", err, string(out))})
		return
	}

	mp3Bytes, err := os.ReadFile(outPath)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"mp3Base64": base64.StdEncoding.EncodeToString(mp3Bytes),
		"bytes":     len(mp3Bytes),
	})
}

func handleAudioVn(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var req struct {
		DataBase64 string `json:"dataBase64"`
		Ext        string `json:"ext"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 40<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	raw, err := base64.StdEncoding.DecodeString(req.DataBase64)
	if err != nil || len(raw) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid base64 payload"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 55*time.Second)
	defer cancel()
	if err := acquireWorker(ctx); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "worker busy"})
		return
	}
	defer releaseWorker()

	tmpDir, err := os.MkdirTemp("", "lcy-vn-*")
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer os.RemoveAll(tmpDir)

	ext := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(req.Ext)), ".")
	if ext == "" {
		ext = "mp3"
	}
	inPath := filepath.Join(tmpDir, "source."+ext)
	outPath := filepath.Join(tmpDir, "output.opus.ogg")
	if err := os.WriteFile(inPath, raw, 0600); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	cmd := exec.CommandContext(ctx, findFFmpeg(), "-y", "-i", inPath, "-vn", "-c:a", "libopus", "-b:a", "48k", "-ar", "48000", "-ac", "1", "-application", "voip", outPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": fmt.Sprintf("ffmpeg failed: %v (%s)", err, string(out))})
		return
	}

	oggBytes, err := os.ReadFile(outPath)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	seconds := 0
	probeOut, probeErr := exec.CommandContext(ctx, findFFprobe(), "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", outPath).Output()
	if probeErr == nil {
		if f, err := strconv.ParseFloat(strings.TrimSpace(string(probeOut)), 64); err == nil && f > 0 {
			seconds = int(f + 0.5)
		}
	}

	waveform := make([]byte, 64)
	for i := 0; i < 64; i++ {
		idx := (i * len(oggBytes)) / 64
		if idx < len(oggBytes) {
			waveform[i] = byte(15 + (int(oggBytes[idx]) % 70))
		} else {
			waveform[i] = 25
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"oggBase64":      base64.StdEncoding.EncodeToString(oggBytes),
		"seconds":        seconds,
		"waveformBase64": base64.StdEncoding.EncodeToString(waveform),
	})
}

func main() {
	socketFlag := flag.String("socket", "", "Unix domain socket path")
	addrFlag := flag.String("addr", "127.0.0.1:18741", "TCP HTTP listen address")
	flag.Parse()

	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": "asta-media"})
	})
	mux.HandleFunc("/sticker/webp", handleStickerWebp)
	mux.HandleFunc("/audio/mp3", handleAudioMp3)
	mux.HandleFunc("/audio/vn", handleAudioVn)

	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}

	var ln net.Listener
	var err error
	if *socketFlag != "" {
		_ = os.Remove(*socketFlag)
		ln, err = net.Listen("unix", *socketFlag)
		if err != nil {
			log.Fatalf("listen unix failed: %v", err)
		}
		defer os.Remove(*socketFlag)
		log.Printf("asta-media listening on unix:%s", *socketFlag)
	} else {
		ln, err = net.Listen("tcp", *addrFlag)
		if err != nil {
			log.Fatalf("listen tcp failed: %v", err)
		}
		log.Printf("asta-media listening on http://%s", *addrFlag)
	}

	go func() {
		if err := srv.Serve(ln); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}
