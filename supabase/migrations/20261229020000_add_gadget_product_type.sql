DO $$
DECLARE
  product_type_constraint text;
BEGIN
  SELECT pg_get_constraintdef(oid)
  INTO product_type_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.products'::regclass
    AND conname = 'products_type_check';

  IF product_type_constraint IS NULL THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_type_check
      CHECK (type IN ('shirt', 'wallet', 'gadget'));
  ELSIF position('gadget' IN lower(product_type_constraint)) = 0 THEN
    ALTER TABLE public.products
      DROP CONSTRAINT products_type_check;

    ALTER TABLE public.products
      ADD CONSTRAINT products_type_check
      CHECK (type IN ('shirt', 'wallet', 'gadget'));
  END IF;
END;
$$;

UPDATE public.products
SET type = 'gadget'
WHERE type = 'wallet'
  AND lower(trim(category)) IN ('gadget', 'gadgets');
