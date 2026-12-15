CREATE EXTENSION IF NOT EXISTS vector;
-- 保留原始紀錄與完整浮點精度，向量欄位只用於排序。
CREATE TABLE ff_videos (
  id text PRIMARY KEY,
  payload json NOT NULL CHECK (payload->>'id' = id)
);
CREATE TABLE ff_segments (
  video_id text REFERENCES ff_videos(id),
  position integer NOT NULL,
  embedding vector(768),
  PRIMARY KEY(video_id, position)
);
