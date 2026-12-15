CREATE TABLE ff_subtitle_history(id bigserial PRIMARY KEY,video text NOT NULL REFERENCES ff_videos,actor uuid REFERENCES ff_users,payload json NOT NULL,created timestamptz DEFAULT now());
