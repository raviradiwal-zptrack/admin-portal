# Zivanta ZMC (Zivanta Management Console)

A separate website (not the mobile PWA) for reviewing daily MR field
activity in depth: pick a date and an MR, see everything they logged that
day — doctor/chemist visits, geotag on first visits, stock supply/check
entries — and reply directly under any entry to ask a question, which the
MR sees and can answer from their own app. No more discussing it over
WhatsApp or calls.

## 1. Point it at your API
Add this line in `index.html`, right before the closing `<script>` tag's
`API_BASE` line, or just edit the `API_BASE` fallback directly:
```html
<script>window.ZIVANTA_API_BASE = "https://zivanta-tracker-api.onrender.com/api";</script>
```

## 2. Deploy
This is one self-contained HTML file — deploy it exactly like the MR
frontend: push to its own GitHub repo, import into Netlify, done. Free,
separate URL from the MR-facing app (e.g. `zivanta-admin.netlify.app`),
so MRs never see this and you don't need a second login system — it's the
same login endpoint, just gated to `role: 'admin'` accounts.

## 3. Using it
- **Date** — defaults to today; quick buttons for Today/Yesterday, or pick
  any date.
- **MR** — dropdown populated from your actual user accounts. Leave on
  "All MRs" to see the whole team's day at once.
- **Activity Type** — narrow to just doctor visits, or chemist
  visits/stock activity.
- **Search** — filter by doctor/chemist name within the selected day.
- **Summary cards** — total visits, first visits (new relationships
  logged that day), doctors seen, chemists seen, stock entries — a
  quick pulse-check before reading the detail.
- **Timeline** — every visit and stock entry for the filters chosen,
  newest first. Visit entries show the comment, photo (if any), and a
  "📍 First visit" badge with exact coordinates when applicable. Stock
  entries show product, supplied vs. checked, and quantity.
- **Reply / ask a question** — click under any visit to open its thread.
  Type a question or note and send it — it's stored against that exact
  visit. The MR sees it in their own app under that same visit's comment
  feed and can reply right there. Fully two-way, all in one place.

## Flagged for Review (v1.9.0)
A panel in the sidebar lists every doctor/chemist an MR has flagged as
invalid or incorrect — newest first, with who flagged it and why. Two
actions per item: **Delete** (permanently removes the record and its
history — confirmed before it happens) or **Not actually a problem**
(clears the flag, record stays as-is). MRs can flag records from the
mobile app but cannot delete them — that's deliberately admin-only, both
in this portal and enforced server-side.

## Product Catalog (v2.0.0)
A panel in the sidebar lists every product (active and inactive), with a
form to add a new one (name + range). Each product has a
Deactivate/Activate toggle instead of a delete — products already linked
to doctor-chemist relationships or stock records shouldn't disappear
outright. This is the same catalog used for doctor-chemist product
linking, chemist stock tracking, and the MR app's new Samples section.

## Notes
- Only accounts with `role: 'admin'` can log in here — MR accounts will
  get an "not an admin login" message, by design.
- This shares the same backend and database as the MR app — no separate
  setup needed beyond pointing it at the same API URL.
