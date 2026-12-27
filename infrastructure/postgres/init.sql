-- ASL FarmLink PostgreSQL Initialization
-- Ensures required extensions are available in the primary database.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
