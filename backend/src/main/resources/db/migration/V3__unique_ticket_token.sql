ALTER TABLE transaction_tickets
  ADD CONSTRAINT uq_tickets_token_day_token UNIQUE (token_day, token);
