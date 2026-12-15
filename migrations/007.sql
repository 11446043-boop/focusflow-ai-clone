CREATE TABLE ff_questions(course uuid REFERENCES ff_courses, question text NOT NULL, topic text NOT NULL, created timestamptz DEFAULT now());
CREATE INDEX ff_question_date ON ff_questions(course,created DESC);
