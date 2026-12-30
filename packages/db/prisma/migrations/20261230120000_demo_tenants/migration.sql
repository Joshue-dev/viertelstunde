-- AlterTable
ALTER TABLE "tenant" ADD COLUMN     "is_demo" BOOLEAN NOT NULL DEFAULT false;

-- The app cannot read the tenant table before it knows the tenant. This function runs
-- with the owner's rights and reveals one thing: the ID behind an exact demo slug.
CREATE FUNCTION resolve_demo_tenant(demo_slug text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT id FROM public.tenant WHERE slug = demo_slug AND is_demo
$$;

REVOKE ALL ON FUNCTION resolve_demo_tenant(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_demo_tenant(text) TO viertelstunde_app;
