-- The order in which this list's shopper walks the departments. Null means the default order.
alter table public.lists add column department_order text[];
