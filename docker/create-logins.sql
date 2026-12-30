-- Local development only. The first migration grants these roles their access.
CREATE ROLE viertelstunde_app NOLOGIN;
CREATE ROLE viertelstunde_price_import NOLOGIN;
CREATE USER app_login PASSWORD 'local' IN ROLE viertelstunde_app;
CREATE USER price_login PASSWORD 'local' IN ROLE viertelstunde_price_import;
CREATE USER jobs_login PASSWORD 'local';
CREATE SCHEMA pgboss AUTHORIZATION jobs_login;
