-- 1 of 2 for the direct marketplace. New values only: PostgreSQL can use them from the next file on.
-- docs/MARKETPLACE.md explains the whole change.

-- The driver has ended the trip and the customer has not paid yet.
alter type public.booking_status add value 'payment_due' after 'on_trip';
-- Paid in the app through the payment company.
alter type public.payment_method add value 'online';

create type public.offer_status as enum (
  'open',
  -- The driver took it back before the customer chose.
  'withdrawn',
  'chosen',
  -- The customer chose someone else, or the booking ended.
  'lost',
  -- The driver was chosen and then gave the trip back, or was blocked.
  'left'
);
