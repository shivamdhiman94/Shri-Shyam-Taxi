# Phase 1 — UI/UX scope

## Visual direction

Closely follow the supplied taxi-marketplace reference: warm white/light-grey surfaces, orange highlights, compact booking cards, simple line icons, small section headings, and a fixed five-item bottom navigation on mobile. Preserve the familiar information architecture while using Shri Shyam Taxi branding and original assets.

**Replaced on 29 December 2026** by the dark "Night Drive" design. Its colours and font are in `mobile/src/theme/`.

## Mobile screens

1. Login / phone number entry
2. Market dashboard
3. My Bookings — Posted and Received tabs
4. Create Booking — One Way / Round Trip, vehicle type, pickup, drop, date, time, notes
5. Chat list and conversation UI (demo only)
6. Profile and account menu
7. Personal Information, My Network, Offers & Contest, Manage Drivers, Manage Vehicles, Payment Methods, Language, Transactions, About Us, Privacy Policy, App Tutorials

## User roles

One mobile app for everyone; each role sees the features it is allowed to use.

1. Admin / Owner
2. Customer
3. Taxi Supplier

## Admin / Owner area (inside the mobile app)

There is no admin website. These are planned mobile screens and are not built yet.

1. Overview dashboard
2. Booking management
3. Customers and suppliers
4. Drivers and vehicles
5. Reports and settings

Also planned and not built yet: real mobile number authentication, role-based access and notifications.

## Important prototype boundary

All Phase 1 content is mock/demo data. Phone number entry does not send OTP. Chat does not send messages to another person. Booking actions do not publish real trips. No payments or personal data are transmitted or persisted.

## Before Phase 2

Client must approve the screen layouts and confirm whether the owner phone number is only a contact/support number or also an admin sign-in number. Real authentication and permissions will be designed separately.
