-- Corrects 20261229100000_booking_protection.sql, which is already applied to the test project and so stays as it is.
-- Changes no data and can run again. docs/BOOKING-MIGRATION.md explains how to apply and undo both files.

-- ---------------------------------------------------------------------------------------------
-- Who can start the expiry
-- ---------------------------------------------------------------------------------------------

-- So far only a default from the first migration kept everyone out. Now it no longer depends on that. The scheduler
-- runs as the owner, who keeps the right.
revoke all on function private.expire_bookings() from public, anon, authenticated, service_role;
-- A trigger works without this right for the person who books.
revoke all on function private.limit_open_bookings() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- A reason needs a visible character
-- ---------------------------------------------------------------------------------------------

-- The same as before, except for the check of the reason. Before, a tab, a line break or an invisible character
-- counted as one. The rights of the function stay.
create or replace function private.cancel_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.bookings
  set status = 'cancelled', status_note = p_reason
  where id = p_booking_id
    and (
      (
        customer_id = private.active_user_id()
        and status in ('pending', 'confirmed', 'assigned')
      )
      or (
        private.is_admin()
        and status in ('pending', 'confirmed', 'assigned', 'on_trip')
      )
    );

  if not found then
    raise sqlstate 'PT404' using message = 'No booking found that you can cancel';
  end if;

  -- The error also undoes the change above. The list holds the spaces of Unicode and the characters without a width.
  if coalesce(p_reason, '')
      !~ '[^\s\u0085\u00A0\u00AD\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F-\u2064\u3000\uFEFF]'
    and not private.is_admin()
  then
    raise sqlstate 'PT400' using message = 'Give a reason for cancelling';
  end if;
end;
$$;
