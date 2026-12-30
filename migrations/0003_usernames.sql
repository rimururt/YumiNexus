
ALTER TABLE users
ADD COLUMN username TEXT;

UPDATE users
SET username = 'rimururt'
WHERE id = 'f85e1c0c-a875-4a86-8452-169e8d535117';

UPDATE users
SET username = 'ana'
WHERE id = '9dca08fc-f00b-4125-b94e-46e2f6f4db28';

CREATE UNIQUE INDEX idx_users_username
ON users(username);
