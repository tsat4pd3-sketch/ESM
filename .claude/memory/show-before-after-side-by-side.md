---
name: show-before-after-side-by-side
description: "When showing UI change screenshots, present one labelled before/after side-by-side comparison, not separate image windows"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 3f736567-3c30-424a-8356-e98f23a00f93
  modified: 2026-12-07T02:47:28.169Z
---

On 07/12/2026 I opened 3 loose screenshots in the image viewer to show a colour fix; the user said "ไม่เอาแบบนี้ เวลาจะโชว์รูป ให้โชว์ before-after เพื่อให้เห็นความต่าง".

**Why:** Separate images (or before stacked on after with only a divider line) make a subtle change impossible to spot; the user has to compare from memory.

**How to apply:** Build one comparison page: before (left) and after (right) of the *same crop* side by side, labelled "ก่อน"/"หลัง" with the actual change (e.g. hex + contrast), zoomed to the region that changed, plus a hint of what to look at. Check it renders before opening it. Say it is mock data. Related: [[read-design-rules-first]]
