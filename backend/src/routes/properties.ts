import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { authenticate, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { randomUUID } from "crypto";
import https from "https";

const router = Router();
router.use(authenticate);

interface Property {
  id: string;
  name: string;
  propertyType: string;
  starRating: string;
  address: string;
  city: string;
  state: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  description: string;
  managerName: string;
  managerTitle: string;
  aiInstructions: string;
  createdAt: string;
}

async function getProperties(businessId: string): Promise<Property[]> {
  const row = await prisma.settings.findFirst({ where: { businessId, section: "properties" } });
  return row ? (JSON.parse(row.data) as Property[]) : [];
}

async function saveProperties(businessId: string, props: Property[]): Promise<void> {
  const existing = await prisma.settings.findFirst({ where: { businessId, section: "properties" } });
  if (existing) {
    await prisma.settings.update({ where: { id: existing.id }, data: { data: JSON.stringify(props) } });
  } else {
    await prisma.settings.create({ data: { businessId, section: "properties", data: JSON.stringify(props) } });
  }
}

async function getActiveId(businessId: string): Promise<string | null> {
  const row = await prisma.settings.findFirst({ where: { businessId, section: "active_property" } });
  return row ? (JSON.parse(row.data) as { id: string }).id : null;
}

async function setActiveId(businessId: string, id: string): Promise<void> {
  const existing = await prisma.settings.findFirst({ where: { businessId, section: "active_property" } });
  if (existing) {
    await prisma.settings.update({ where: { id: existing.id }, data: { data: JSON.stringify({ id }) } });
  } else {
    await prisma.settings.create({ data: { businessId, section: "active_property", data: JSON.stringify({ id }) } });
  }
}

function httpsGet(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    https.get(url, r => {
      let d = ""; r.on("data", c => d += c); r.on("end", () => resolve(d)); r.on("error", reject);
    }).on("error", reject);
  });
}

// GET /api/properties
router.get("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const bId = req.businessId!;
  const props = await getProperties(bId);
  let activeId = await getActiveId(bId);
  if (!activeId && props.length > 0) activeId = props[0].id;
  return res.json({ success: true, data: { properties: props, activeId } });
}));

// GET /api/properties/search?q=...  (uses SA-level Places API key from global settings)
router.get("/search", asyncHandler(async (req: AuthRequest, res: Response) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.json({ success: true, data: [] });

  // Try tenant-level key first, fall back to platform key
  const tenantRow = await prisma.settings.findFirst({ where: { businessId: req.businessId, section: "google" } });
  const tenantKey = tenantRow ? (JSON.parse(tenantRow.data) as Record<string, string>).apiKey : "";
  const platformRow = await prisma.globalSetting.findUnique({ where: { section: "google" } });
  const platformKey = platformRow ? (JSON.parse(platformRow.data) as Record<string, string>).apiKey : "";
  const apiKey = tenantKey || platformKey;

  if (!apiKey) return res.status(400).json({ success: false, error: "Google Places API key not configured" });

  const json = JSON.parse(await httpsGet(
    `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(q)}&types=establishment&key=${apiKey}`
  ));

  if (json.status !== "OK" && json.status !== "ZERO_RESULTS") {
    return res.status(400).json({ success: false, error: `Google API error: ${json.status} — ${json.error_message || ""}` });
  }

  return res.json({
    success: true,
    data: (json.predictions || []).map((p: any) => ({
      placeId:       p.place_id,
      description:   p.description,
      mainText:      p.structured_formatting?.main_text || p.description,
      secondaryText: p.structured_formatting?.secondary_text || "",
    })),
  });
}));

// GET /api/properties/place-details/:placeId
router.get("/place-details/:placeId", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenantRow = await prisma.settings.findFirst({ where: { businessId: req.businessId, section: "google" } });
  const tenantKey = tenantRow ? (JSON.parse(tenantRow.data) as Record<string, string>).apiKey : "";
  const platformRow = await prisma.globalSetting.findUnique({ where: { section: "google" } });
  const platformKey = platformRow ? (JSON.parse(platformRow.data) as Record<string, string>).apiKey : "";
  const apiKey = tenantKey || platformKey;

  if (!apiKey) return res.status(400).json({ success: false, error: "Google Places API key not configured" });

  const fields = "name,formatted_address,formatted_phone_number,website,address_components,types";
  const json = JSON.parse(await httpsGet(
    `https://maps.googleapis.com/maps/api/place/details/json?place_id=${req.params.placeId}&fields=${fields}&key=${apiKey}`
  ));

  if (json.status !== "OK") {
    return res.status(400).json({ success: false, error: `Google API error: ${json.status}` });
  }

  const r = json.result;
  const comp: Record<string, string> = {};
  for (const c of (r.address_components || [])) {
    for (const t of c.types) comp[t] = c.long_name;
  }

  const types = (r.types || []) as string[];
  const propertyType =
    types.includes("lodging") || types.includes("hotel") ? "hotel" :
    types.includes("restaurant") ? "restaurant" :
    types.includes("cafe") ? "cafe" :
    types.includes("spa") ? "spa" : "hotel";

  return res.json({
    success: true,
    data: {
      name:         r.name || "",
      address:      r.formatted_address || "",
      phone:        r.formatted_phone_number || "",
      website:      r.website || "",
      city:         comp["locality"] || comp["administrative_area_level_2"] || "",
      state:        comp["administrative_area_level_1"] || "",
      country:      comp["country"] || "",
      propertyType,
    },
  });
}));

// POST /api/properties
router.post("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const bId  = req.businessId!;
  const props = await getProperties(bId);
  const body  = req.body as Partial<Property>;
  const newProp: Property = {
    id:             randomUUID(),
    name:           body.name || "New Property",
    propertyType:   body.propertyType || "hotel",
    starRating:     body.starRating || "",
    address:        body.address || "",
    city:           body.city || "",
    state:          body.state || "",
    country:        body.country || "",
    phone:          body.phone || "",
    email:          body.email || "",
    website:        body.website || "",
    description:    body.description || "",
    managerName:    body.managerName || "",
    managerTitle:   body.managerTitle || "",
    aiInstructions: body.aiInstructions || "",
    createdAt:      new Date().toISOString(),
  };
  props.push(newProp);
  await saveProperties(bId, props);
  if (props.length === 1) await setActiveId(bId, newProp.id);
  return res.status(201).json({ success: true, data: newProp });
}));

// PUT /api/properties/:id
router.put("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const bId  = req.businessId!;
  const props = await getProperties(bId);
  const idx   = props.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, error: "Property not found" });
  props[idx] = { ...props[idx], ...(req.body as Partial<Property>), id: props[idx].id };
  await saveProperties(bId, props);
  return res.json({ success: true, data: props[idx] });
}));

// DELETE /api/properties/:id
router.delete("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const bId   = req.businessId!;
  const props  = await getProperties(bId);
  const idx    = props.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, error: "Property not found" });
  const removed = props.splice(idx, 1)[0];
  await saveProperties(bId, props);
  const activeId = await getActiveId(bId);
  if (activeId === removed.id && props.length > 0) await setActiveId(bId, props[0].id);
  return res.json({ success: true, message: "Property deleted" });
}));

// POST /api/properties/:id/activate
router.post("/:id/activate", asyncHandler(async (req: AuthRequest, res: Response) => {
  const bId  = req.businessId!;
  const props = await getProperties(bId);
  const prop  = props.find(p => p.id === req.params.id);
  if (!prop) return res.status(404).json({ success: false, error: "Property not found" });
  await setActiveId(bId, prop.id);
  return res.json({ success: true, data: { activeId: prop.id } });
}));

export default router;
