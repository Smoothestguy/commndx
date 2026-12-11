CREATE INDEX IF NOT EXISTS idx_invoice_line_items_invoice_id ON public.invoice_line_items (invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON public.invoices (customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_job_order_id ON public.invoices (job_order_id);
CREATE INDEX IF NOT EXISTS idx_location_attendance_personnel_id ON public.location_attendance (personnel_id);
CREATE INDEX IF NOT EXISTS idx_punch_link_events_visit_personnel_id ON public.punch_link_events (visit_personnel_id);
CREATE INDEX IF NOT EXISTS idx_time_entries_job_order_id ON public.time_entries (job_order_id);
CREATE INDEX IF NOT EXISTS idx_application_attempts_job_posting_id ON public.application_attempts (job_posting_id);