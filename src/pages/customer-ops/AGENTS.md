# Customer Ops rules
- Customer Ops users are blocked from direct tables/views/storage by restrictive policies; use only dollar-free `customer_ops_*` functions. New definer views must exclude them.
- `Attendance` and `Missing` are shared with the agency portal (`pages/agency-portal/AgencyHours.tsx`) through the optional `source` prop; its default must keep the customer account's behaviour unchanged.
