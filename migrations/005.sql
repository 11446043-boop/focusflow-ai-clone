CREATE TABLE ff_media(video text PRIMARY KEY REFERENCES ff_videos, bytes bytea NOT NULL CHECK(octet_length(bytes)<=16777216),mime text NOT NULL);
