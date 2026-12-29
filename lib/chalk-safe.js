'use strict'
/**
 * chalk-safe — chalk 4 (CommonJS) dengan fallback tanpa warna.
 * Kenapa: settings.js me-require chalk di baris pertama. Kalau
 * node_modules belum lengkap (npm install kepotong di panel),
 * bot langsung mati "Cannot find module 'chalk'" sebelum sempat
 * menampilkan error apa pun. Dengan fallback ini bot tetap nyala
 * (log tanpa warna) dan user bisa menjalankan npm install ulang.
 * chalk 5+ adalah ESM-only dan tidak bisa di-require dari CommonJS,
 * jadi versi di package.json dipin tepat 4.1.2.
 */
try {
  module.exports = require('chalk')
} catch (e) {
  console.warn('[chalk-safe] module chalk tidak ditemukan, memakai fallback tanpa warna. Jalankan: npm install')
  const identity = (...args) => args.join(' ')
  const make = () => new Proxy(identity, {
    get: (target, prop) => {
      if (prop === 'level') return 0
      if (prop === 'supportsColor') return false
      if (prop === Symbol.toPrimitive) return () => ''
      return make()
    },
    apply: (target, thisArg, args) => args.join(' ')
  })
  module.exports = make()
}
