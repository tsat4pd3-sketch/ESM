---
name: read-design-rules-first
description: "Before building or changing any ESM page UI, read docs/UI-CONVENTIONS.md (esp. §6.35 KpiTile/NoticeBar/pg-btn) and docs/UI-STANDARD.md, and reuse shared components"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 3f736567-3c30-424a-8356-e98f23a00f93
  modified: 2026-12-04T10:29:51.377Z
---

On 04/12/2026 the user said "อ่านกฏdesignด้วยสิทีหลัง" (read the design rules next time). Store Usage shipped with its own hand-made chips, cards and notices, and it looked different from other pages.

**Why:** The user's standing direction is one look across every page. Each module drawing its own UI is the main complaint ("ux/ui ใช้งานยาก ปุ่มเยอะ pattern ไม่เหมือนกัน").

**How to apply:** Before writing any page UI, read UI-CONVENTIONS §0.1, §6.8, §6.17 and §6.35, plus UI-STANDARD.md. Use the shared pieces:
- number cards: KpiTile
- notices: NoticeBar
- buttons: pg-btn
- filters: FilterBar / Segmented / SideFilterChips
- tables and status chips the same as other pages

Never define local Chip/Notice/card styles. Compare with ui-shot screenshots of a sibling page before merging. Related: [[windows-guard-failures-not-noise]]
