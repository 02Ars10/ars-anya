CREATE TABLE guest_responses (
  id SERIAL PRIMARY KEY,
  submission_id TEXT NOT NULL UNIQUE,
  guest_name TEXT NOT NULL,
  companions TEXT NOT NULL,
  drinks TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
