CREATE TABLE ff_course_covers (
 course uuid PRIMARY KEY REFERENCES ff_courses(id),
 image bytea NOT NULL CHECK(octet_length(image) BETWEEN 1 AND 1048576)
);
