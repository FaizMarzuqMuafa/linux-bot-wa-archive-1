use napi::bindgen_prelude::*;
use napi_derive::napi;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet, VecDeque};

#[napi]
pub fn sha256_hex(input: Buffer) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_ref());
    let result = hasher.finalize();
    let mut out = String::with_capacity(64);
    for b in result {
        out.push_str(&format!("{:02x}", b));
    }
    out
}

#[napi]
pub fn score_spam_signal(text: String, recent_count: u32) -> u32 {
    let clean = text.trim();
    if clean.is_empty() {
        return 0;
    }
    let mut score: u32 = 0;
    if recent_count >= 5 {
        score += 40;
    } else if recent_count >= 3 {
        score += 20;
    }

    if clean.encode_utf16().count() > 800 {
        score += 20;
    }

    let mut chars = HashSet::new();
    for ch in clean.to_lowercase().chars() {
        chars.insert(ch);
        if chars.len() > 5 {
            break;
        }
    }
    if clean.chars().count() >= 25 && chars.len() <= 4 {
        score += 35;
    }

    let url_count = clean.matches("http://").count() + clean.matches("https://").count();
    if url_count >= 3 {
        score += 25;
    }

    score.min(100)
}

#[napi]
pub struct MessageDeduper {
    max_size: usize,
    ttl_ms: f64,
    entries: HashMap<String, f64>,
    order: VecDeque<String>,
}

#[napi]
impl MessageDeduper {
    #[napi(constructor)]
    pub fn new(max_size: Option<u32>, ttl_ms: Option<f64>) -> Self {
        Self {
            max_size: max_size.unwrap_or(5000).max(100) as usize,
            ttl_ms: ttl_ms.unwrap_or(300000.0).max(1000.0),
            entries: HashMap::new(),
            order: VecDeque::new(),
        }
    }

    #[napi]
    pub fn check_and_mark(&mut self, id: String, now_ms: Option<f64>) -> bool {
        if id.is_empty() {
            return false;
        }
        let now = now_ms.unwrap_or(0.0);
        if let Some(&prev) = self.entries.get(&id) {
            if now - prev < self.ttl_ms {
                return true;
            }
        }
        self.entries.insert(id.clone(), now);
        self.order.push_back(id);

        while self.entries.len() > self.max_size {
            if let Some(oldest) = self.order.pop_front() {
                if let Some(&ts) = self.entries.get(&oldest) {
                    if now - ts >= self.ttl_ms || self.entries.len() > self.max_size {
                        self.entries.remove(&oldest);
                    }
                }
            } else {
                break;
            }
        }
        false
    }

    #[napi]
    pub fn size(&self) -> u32 {
        self.entries.len() as u32
    }
}

#[napi(object)]
pub struct SpamVerdict {
    pub action: String,
    pub spam_score: u32,
    pub retry_after_ms: f64,
}

#[napi]
pub struct SpamGuard {
    max_hits: u32,
    window_ms: f64,
    block_score: u32,
    senders: HashMap<String, (f64, u32)>,
}

#[napi]
impl SpamGuard {
    #[napi(constructor)]
    pub fn new(max_hits: u32, window_ms: f64, block_score: u32) -> Self {
        Self { max_hits, window_ms, block_score, senders: HashMap::new() }
    }

    #[napi]
    pub fn check(&mut self, sender: String, text: String, now_ms: f64) -> SpamVerdict {
        let window = self.window_ms;
        if self.senders.len() >= 5000 && !self.senders.contains_key(&sender) {
            self.senders.retain(|_, v| now_ms - v.0 < window);
            if self.senders.len() >= 5000 {
                if let Some(k) = self.senders.keys().next().cloned() {
                    self.senders.remove(&k);
                }
            }
        }
        let entry = self.senders.entry(sender).or_insert((now_ms, 0));
        if now_ms - entry.0 >= window {
            *entry = (now_ms, 0);
        }
        entry.1 = entry.1.saturating_add(1);
        let (start, count) = *entry;
        let spam_score = score_spam_signal(text, count);
        let limited = count > self.max_hits;
        let action = if limited {
            "rate-limit"
        } else if spam_score >= self.block_score {
            "spam"
        } else {
            "allow"
        };
        SpamVerdict {
            action: action.to_string(),
            spam_score,
            retry_after_ms: if limited { (window - (now_ms - start)).max(0.0) } else { 0.0 },
        }
    }
}
