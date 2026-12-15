let z = null;
try {
    const mod = await import('zod');
    z = mod.z || mod.default?.z || null;
} catch {}

export function validateEnv(env = process.env) {
    if (!z) return { ok: true, skipped: true, data: env };

    const schema = z.object({
        OWNER_NUMBER: z.string().regex(/^\d{7,16}$/, 'OWNER_NUMBER harus berupa digit nomor internasional tanpa "+"').optional().or(z.literal('')),
        CUSTOM_PAIRING: z.string().length(8, 'CUSTOM_PAIRING harus tepat 8 karakter').optional().or(z.literal('')),
        PORT: z.coerce.number().int().min(1).max(65535).optional(),
        MONGO_URI: z.string().refine(
            (v) => !v || v.startsWith('mongodb://') || v.startsWith('mongodb+srv://'),
            'MONGO_URI harus diawali mongodb:// atau mongodb+srv://'
        ).optional().or(z.literal('')),
        MONGO_DB_NAME: z.string().min(1).optional().or(z.literal('')),
        AUTH_STORAGE: z.enum(['json', 'sqlite']).optional().or(z.literal('')),
        CACHE_SCALE: z.coerce.number().min(1).max(8).optional(),
        DISABLE_HOT_RELOAD: z.enum(['true', 'false']).optional().or(z.literal('')),
        API_BASE_URL: z.string().url('API_BASE_URL harus berupa URL valid').optional().or(z.literal('')),
        AM_API_BASE: z.string().url('AM_API_BASE harus berupa URL valid').optional().or(z.literal(''))
    }).passthrough();

    const parsed = schema.safeParse(env);
    if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`);
        console.warn(`[EnvSchema] Peringatan konfigurasi .env:\n - ${issues.join('\n - ')}`);
        return { ok: false, issues, data: env };
    }
    return { ok: true, data: parsed.data };
}

export default validateEnv;
