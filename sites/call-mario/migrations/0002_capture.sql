-- Capture slice: which checklist photo a media row is (wall, room, outlet, tv-label, mount-box),
-- and an insertion order that never ties, so "newest upload wins" does not depend on clock resolution.
ALTER TABLE media ADD COLUMN label text;
ALTER TABLE media ADD COLUMN seq bigserial;
