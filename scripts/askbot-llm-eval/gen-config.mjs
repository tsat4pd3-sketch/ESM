/* 🤖 สร้าง eval-config.json ให้สคริปต์ทดสอบ AI (eval.ps1) — ดึงเครื่องมือ + ข้อความระบบจากของจริง
   (`src/utils/askBotLlm.js`) ⇒ สิ่งที่ทดสอบ = สิ่งที่แอปจะส่งให้ AI จริง ไม่มีชุดที่ 2
   แก้ `askBotLlm.js` แล้วต้องรันใหม่:  node scripts/askbot-llm-eval/gen-config.mjs
   📄 docs/modules/askbot.md §ขั้น AI */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { llmTools, llmMessages } from '../../src/utils/askBotLlm.js';

const here = dirname(fileURLToPath(import.meta.url));
/* วันที่ใส่เป็นตัวแทน — eval.ps1 แทนด้วยวันทำงานจริงตอนรัน (ก่อน 08:00 = เมื่อวาน) */
const system = llmMessages('', { today: '{{TODAY}}' })[0].content;
writeFileSync(join(here, 'eval-config.json'), JSON.stringify({ system, tools: llmTools() }, null, 2) + '\n', 'utf8');
console.log('เขียน eval-config.json แล้ว —', llmTools().length, 'เครื่องมือ');
