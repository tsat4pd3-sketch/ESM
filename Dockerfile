# ══ 🐳 ESM — container image สำหรับขึ้น INET / server บริษัท (2026-12-02) ═══════════════════
#   ขั้น 1 ของ "ย้ายเข้า server บริษัท" (docs/modules/deploy.md §Docker image)
#   = เสิร์ฟไฟล์หน้าเว็บอย่างเดียว · ข้อมูล/auth/รูป/realtime ยังวิ่งตรงไป Supabase เหมือนเดิม
#
#   build:
#     docker build -t esm-web:<tag> \
#       --build-arg VITE_SUPABASE_URL=https://ewhdfqwfwofivojtsizn.supabase.co \
#       --build-arg VITE_SUPABASE_ANON_KEY=<anon/publishable key ของ Main> .
#     เว็บ New Model (IEC): เพิ่ม --build-arg EDITION=nm
#   run:
#     docker run -d -p 8080:8080 --name esm-web esm-web:<tag>
#
#   🔴 ค่า VITE_* ถูก "อบ" ลง JS ตอน build (Vite) — เปลี่ยน project/คีย์ = build image ใหม่
#      ใส่ได้แค่คีย์ anon/publishable (เปิดเผยในเบราว์เซอร์อยู่แล้ว) · ห้ามใส่ service_role เด็ดขาด
#   🔴 build ใน image = `npm run build` ตัวเต็ม (check:context → lint → test → vite)
#      ห้ามแก้เป็น `vite build` ตรงๆ เพื่อให้ผ่าน (ข้ามด่าน build = ผิดกฎ CLAUDE.md)
# ═══════════════════════════════════════════════════════════════════════════════════════════

# ── stage 1: build ────────────────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS build
WORKDIR /app

# esm = ระบบแมส (dist/) · nm = เว็บ New Model (dist-nm/) — ดู src/appEdition*.js
ARG EDITION=esm
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
# ว่าง = ใช้ค่าตั้งต้นใน src/supabaseClient.js (DR "Product DB")
ARG VITE_SUPABASE_DR_URL
ARG VITE_SUPABASE_DR_KEY
# ว่าง = supabase (ระบบเดิม) · group = ระบบกรุ๊ปบน INET — ดู src/appPlatform.js
ARG VITE_ESM_PLATFORM

RUN test -n "$VITE_SUPABASE_URL" && test -n "$VITE_SUPABASE_ANON_KEY" \
 || (echo "❌ ต้องส่ง --build-arg VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY" && exit 1)
RUN case "$EDITION" in esm|nm) ;; *) echo "❌ EDITION ต้องเป็น esm หรือ nm (ได้ '$EDITION')" && exit 1 ;; esac

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# ไม่มี .git ใน context ⇒ gen-changelog เตือนแล้วคง public/changelog.json ที่ commit ไว้ (ตั้งใจ)
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY \
    VITE_SUPABASE_DR_URL=$VITE_SUPABASE_DR_URL \
    VITE_SUPABASE_DR_KEY=$VITE_SUPABASE_DR_KEY \
    VITE_ESM_PLATFORM=$VITE_ESM_PLATFORM
RUN if [ "$EDITION" = "nm" ]; then npm run build:nm && mv dist-nm /out; \
    else npm run build && mv dist /out; fi \
 && test -f /out/index.html && test -f /out/version.json

# ── stage 2: serve ────────────────────────────────────────────────────────────────────────
# nginx แบบไม่ใช้ root · ฟังพอร์ต 8080 (TLS ให้ load balancer/reverse proxy ของ INET ทำ)
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
