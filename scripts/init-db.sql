-- Bootstrap extensions required by GestorMilhas (per D-04, D-18).
-- Mounted read-only into postgres:16-alpine at first container init.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
