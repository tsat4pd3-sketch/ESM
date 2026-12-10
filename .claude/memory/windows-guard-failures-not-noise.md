---
name: windows-guard-failures-not-noise
description: "On this Windows machine npm test shows ~70 false guard failures (backslash paths vs forward-slash allowlists) — never dismiss a failure as \"Windows noise\" without checking whether my own files are listed"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 3f736567-3c30-424a-8356-e98f23a00f93
  modified: 2026-12-04T09:52:10.840Z
---

On 04/12/2026, StoreUsageMockup.jsx tripped 3 regression guards. I dismissed them as Windows path noise and merged. main went red, the Render build failed (`npm run build` runs the tests), and 64 commits from every session were stuck for 7 hours. Other sessions flagged it.

**Why:** On Windows, guard allowlists ('src/pages/X.jsx') never match backslash paths. So ~70 guards fail on every run, and real failures hide among them.

**How to apply:** Before merging, grep the test output for the files I changed (`• src.pages.<File>`). Any hit is real until proven otherwise. Also compare the before/after list of failing tests. Better still, verify on Linux CI. Related: [[deploy-now-label]]
