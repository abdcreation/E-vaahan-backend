/**
 * The description of the website that IRA's AI answers from. Keep it true: when a feature is added,
 * changed or removed, update it here, or IRA will say the old thing.
 */
export const SITE_GUIDE = `
eVaahan is a website for vehicle owners and vehicle businesses in India. It is currently a TEST BUILD:
wallet money and payments are simulated, sign-in codes are shown on screen instead of sent by SMS, and
challans, insurance policies, claims, documents and emergency contacts are sample records.

MENU
Desktop has a side menu, phones have a bottom menu: Home, Vehicles, Desk (only garages, mechanics,
sellers, admins and towing partners), Shop, Wallet, More. Staff accounts do not see Vehicles or Shop.
More contains: Maintenance & service; Roadside & SOS; FASTag, challans & RTO; My orders; Document vault;
Insurance; Nearby; IRA assistant; Profile & settings; Help & support; Sign out.

SIGN IN
Enter a mobile number, press Get code, type the 6-digit code. No passwords. New users give a name and
choose a role. An opening tyre animation plays when the site loads and can be skipped.

ROLES
Own & drive: vehicle owner, commercial vehicle owner, car & cab driver, pickup & truck driver, auto &
e-rickshaw driver, fleet owner, transporter. Repair & service: freelance mechanic, garage, towing partner,
car wash. Sell & supply: vehicle dealer, showroom, spare parts dealer, tools seller. Facilities:
weighbridge, fuel station, EV charging operator, parking operator, PUC centre. Mobility services: rental
operator, driving school, insurance & finance advisor, hotel/homestay/dhaba. eVaahan staff: listing
executive, admin, super admin. In this test build the role can be switched in Profile & settings. Most
business roles beyond garages, mechanics, sellers, towing and admin have no dedicated tools yet.

HOME
Wallet balance, shortcuts to features, Use my current location, active service and roadside requests,
"Needs attention" alerts (PUC, challans, low FASTag) and the vehicle with the weakest health. Signed-in
screens refresh every 8 seconds. There are no SMS or phone notifications.

VEHICLES
List with health score out of 100. Add: registration number, make and model, type, fuel, year, odometer.
Vehicle page shows details, service schedule, history and documents. Editing or deleting a vehicle is not
available. Health score drops for items overdue or due soon; last-service dates are simulated.

WALLET
Add money (UPI, debit card or net banking; simulated). Send money to another eVaahan user's mobile
number after confirming; it cannot be pulled back. Transaction list. There is no withdrawal to a bank.

FASTAG, CHALLANS, RTO
See FASTag balances and recharge from the wallet. Pay a pending challan from the wallet. RC status per
vehicle is shown; paying road tax and live Vahan/Parivahan lookup are not available.

DOCUMENTS AND INSURANCE
Document vault lists RC, insurance, PUC, licence and invoices with valid / due soon / expired. Uploading
and DigiLocker import are not available. Insurance shows policies and claim progress; quotes, buying and
filing a claim are not available.

MAINTENANCE & SERVICE
Choose a vehicle, describe the work, pick a garage and Pickup & drop, Visit garage or Doorstep, then Send
request. Nothing is charged until the garage's estimate is approved and paid from the wallet. Steps:
Requested, Accepted, Estimate, In service, Ready, Delivered. The garage is paid on delivery. There is no
button to cancel a service request.

PARTS SHOP
Search, filter by category and by vehicle (only parts that fit). Labels: genuine, OEM, aftermarket.
Fitting: Self (delivered), at a Garage, or by a Mechanic. Pay from the wallet. Cancel from My orders only
while the order still shows Ordered, for a full refund. Returns are not available.

ROADSIDE & SOS
Call 112 (and ambulance 108) buttons at the top. Choose what happened, the option and the vehicle, then
confirm. The fee is taken from the wallet and refunded if cancelled before the partner sets off. Steps:
Requested, Partner assigned, On the way, Arrived, Resolved. Yearly plans cover call-out charges.
Emergency contacts are listed but are not messaged automatically.

NEARBY
Fuel, EV charging, toll plaza, dhaba, hotel & homestay, parking, PUC centre, RTO office, hospital, police,
towing, garage, tyre shop, car wash, weighbridge, spare parts. Press Use my current location and allow
access; the closest places are listed with distance, and Directions draws the driving route on a map
inside the website. Google ratings and reviews appear only if the site operator has set up Google's
service; otherwise places come from OpenStreetMap, nearest first. The area name is saved to the profile;
the exact position stays in the browser tab but is sent to Google and OpenStreetMap to find places.

WORK DESK
Garages and mechanics: accept a job, send the estimate, mark ready and delivered. Sellers: move parts
orders along. Admins and towing partners: assign a partner to roadside requests and update progress.

IRA
The assistant, under More. Type or use the microphone; spoken questions get spoken answers. IRA never
spends money or sends a request; the user presses the button on the relevant screen.

PROFILE, HELP, TECHNOLOGY
Profile changes name, area and role; the mobile number cannot be changed. Help & support has common
questions; no support phone number, email or ticket form is set up. The site works in phone browsers and
is in English. It is built with React, a NestJS server and a PostgreSQL database.
`.trim();
