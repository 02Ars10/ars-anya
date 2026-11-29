ALTER TABLE guest_responses
ADD COLUMN attendance TEXT CHECK (attendance IN ('yes', 'no'));
