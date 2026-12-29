-- A change that got stuck must not be written later, over a newer one. The browser gives up on a request
-- after 10 seconds, so the database gives up well before that.
alter role service_role set statement_timeout = '4s';
notify pgrst, 'reload config';
