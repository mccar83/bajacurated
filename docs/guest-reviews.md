# Guest feedback · deployment and operating checklist

No automated message or publication. The panel generates one capability link per completed reservation group and the operator copies it into a reviewed message. The public form independently displays the same optional Google review link before and after feedback, regardless of rating, and never requires a public review.

## Deploy order
1. Verify Baja Curated's existing Supabase project `tdcpxawarfgtgnfwdthh`, `bc_bookings.id` UUID, and `public.is_bc_admin()`. Check production access; do not apply to another project.
2. Apply `supabase/migrations/20261231_bc_guest_reviews.sql` to that project. No old data or booking records are modified.
3. Verify grants and RLS. In a test database or transaction that will roll back, test invalid token, valid submission, replay, consent false, approval rejected, consent true and approval/withdrawal. Verify no anonymous direct table access and no non-admin publication. Never seed testimonials in production.
4. Run static scripts/bundle syntax checks and validate preview at mobile widths. Merge only once backend and deploy preview pass. Verify production page and published-list endpoint; do not generate an actual customer link until authorized. No messages are sent by code.

## Panel
Open /panel/reviews/ from the Reseñas navigation link. All actions require authorized admin login. Generate link only after all non-cancelled group reservations are completed; copy EN or ES. Mark sent only after actual manual transmission. Any 1–3 rating or recommendation score <=6 raises a private attention badge until resolved. The dashboard tracks overall, guide, vehicle, route and value averages with response counts and NPS. The testimonial is prominent, separate from private improvement suggestions; only the testimonial, overall rating and optional name may become public with consent and explicit approval. Detailed scores and private comments never leave the authenticated panel. Consent is optional; publishing requires both consent and a nonempty comment and is explicitly confirmed. The main homepage transparently labels the selected testimonials, does not display an aggregate rating, and hides the section when empty.

## Privacy
The random invite token is stored in a non-exposed schema and sent in the fragment of the public form URL; the public RPC accepts it only in the POST body. Guests need not sign in. The reviews table has RLS and no app-role table grants. Public list exposes only approved rating, comment and optional display name. No email, phone, group reference, token, timestamp or private review is exposed. Avoid publishing personally identifying details; unpublish immediately if consent is withdrawn.
