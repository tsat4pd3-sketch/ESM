# 🤖 ทดสอบ AI บนคอมตัวเอง — AskBot ขั้น AI (Ollama · Windows)

วัดว่า AI รุ่นเล็กบนเครื่องนี้ "เลือกเครื่องมือ" ถูกกี่ข้อ ใช้เวลาข้อละกี่วินาที — **ทุกอย่างอยู่ในเครื่องนี้**
(สคริปต์เรียก `http://localhost:11434` เท่านั้น · ไม่แตะฐานข้อมูล ESM · ไม่ต้องขอสิทธิ์ IT)

เครื่องทดลอง: HP ZBook Fury · NVIDIA T1200 **VRAM 4 GB** · RAM 16 GB · Windows 11 ⇒ ใช้รุ่น 3B–4B

## 1. ติดตั้ง Ollama (ครั้งเดียว · ~10 นาที)

1. เข้า **https://ollama.com/download** → เลือก **Windows** → ดาวน์โหลด `OllamaSetup.exe` → ดับเบิลคลิกติดตั้ง
   (ติดตั้งในโฟลเดอร์ผู้ใช้ ปกติไม่ต้องใช้สิทธิ์ admin — ถ้าเครื่องถามรหัส admin แปลว่าเครื่องนี้ถูกล็อก ต้องคุยกับ IT)
2. ติดตั้งเสร็จจะมีไอคอนลามะที่มุมขวาล่าง (system tray) = Ollama ทำงานอยู่
3. เปิด **PowerShell** (กดปุ่ม Windows พิมพ์ `powershell` → Enter) แล้วพิมพ์:
   ```
   ollama --version
   ```
   ขึ้นเลขเวอร์ชัน = ใช้ได้

## 2. โหลดรุ่น AI (ใช้เน็ต · รุ่นละ ~2–2.5 GB)

```
ollama pull qwen2.5:3b
ollama pull qwen3:4b
```

ลองคุยดูว่าใช้ GPU จริงไหม:
```
ollama run qwen2.5:3b "สวัสดี"
ollama ps
```
ช่อง `PROCESSOR` ต้องเป็น **`100% GPU`** — ถ้าขึ้น `CPU` หรือแบ่ง `xx%/xx% CPU/GPU` = VRAM ไม่พอ/ไดรเวอร์ไม่เห็นการ์ด (ส่งรูปมา)

> ⚠️ ตอนถ่ายรูปสเปก เครื่องเหลือ RAM ว่างแค่ ~2 GB — **ปิด Chrome/Excel/โปรแกรมหนักๆ ก่อนทดสอบ** ไม่งั้นเวลาที่วัดได้จะช้ากว่าจริง

## 3. รันสคริปต์ทดสอบ

1. เอา 4 ไฟล์ในโฟลเดอร์นี้ (`eval.ps1` · `eval-config.json` · `questions.json` · `README.md`) ไปไว้โฟลเดอร์เดียวกัน เช่น `C:\askbot-eval`
2. เปิด PowerShell แล้ว:
   ```
   cd C:\askbot-eval
   powershell -ExecutionPolicy Bypass -File .\eval.ps1 -Model qwen2.5:3b
   powershell -ExecutionPolicy Bypass -File .\eval.ps1 -Model qwen3:4b -NoThink
   ```
   (`-NoThink` = ปิดโหมด "คิดยาว" ของ qwen3 ให้ตอบเร็ว · ถ้าขึ้น error ให้รันใหม่โดยไม่ใส่ `-NoThink`)
3. จอจะขึ้นทีละข้อ: 🟢 `OK` ถูกหมด · 🟡 `ARG` เลือกเครื่องมือถูกแต่ค่าผิด (ช่วง/กะ/ชื่อ) · 🔴 `FAIL` เลือกผิด
4. ท้ายสุดขึ้นสรุป + ไฟล์ `result-<รุ่น>.csv` (เปิดใน Excel ได้ ภาษาไทยไม่เพี้ยน)

**ส่งกลับมา:** รูปหน้าจอสรุปท้ายสุดของทั้ง 2 รุ่น + ไฟล์ `result-*.csv`

## 4. อ่านผลยังไง (เกณฑ์ตั้งต้น — ปรับได้)

| ผล | ความหมาย |
|---|---|
| ถูกเครื่องมือ ≥ 90% · ไม่เกินข้อละ ~5 วินาที | รุ่นเล็กพอใช้ → ไปต่อขั้นต่อเข้าหน้าแชท |
| 70–90% | ใช้ได้แบบ "AI ช่วย + ถอยไปตัวจับคำเดิม" หรือปรับข้อความระบบแล้ววัดใหม่ |
| < 70% หรือช้ามาก | รุ่นเล็กไม่พอ → ต้องเครื่อง VRAM 12–16 GB (ใช้ตัวเลขนี้ประกอบการขอ) |

ข้อที่เฉลยเป็น `(none)` = คำถามที่ระบบยังไม่มีเครื่องมือตอบ — AI **ต้องไม่เรียกเครื่องมือ** (ถ้าเรียก = เดามั่ว นับผิด)

## เพิ่มคำถามเอง

แก้ `questions.json` (บันทึกเป็น UTF-8) — 1 บรรทัดต่อ 1 ข้อ:
```json
{ "q": "คำถามแบบที่หน้างานพิมพ์จริง", "tool": "oee", "subject": "HDF1", "period": "yesterday" }
```
- `tool` = หนึ่งใน `oee` `oee_lowest` `downtime_top` `down_now` `mo_open` `fourm_pending` `scrap_report` `defect_top` `attendance` `production` หรือ `null` (ไม่มีเครื่องมือตอบ)
- ใส่เฉพาะค่าที่อยากตรวจ: `subject` (ชื่อไลน์/พาร์ท · เทียบแบบ "มีคำนี้อยู่") · `period` (`today` `yesterday` `this_week` `last_week` `this_month` `last_month` `month`) · `month` · `shift` (`day` `night` `current` `previous`)
- 6 ข้อที่มี `"src": "real"` มาจากคำถามจริงที่แชทตอบไม่ได้ (`askbot_unanswered`) · ที่เหลือเขียนขึ้นให้ครบทุกเครื่องมือ

## สำหรับนักพัฒนา

`eval-config.json` สร้างจากของจริง (`src/utils/askBotLlm.js`) — แก้ไฟล์นั้นแล้วต้องรัน `node scripts/askbot-llm-eval/gen-config.mjs` ใหม่
· 📄 `docs/modules/askbot.md` §ขั้น AI
