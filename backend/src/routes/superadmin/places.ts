import { Router, Response } from "express";
import https from "https";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";

const router = Router();
router.use(authenticateSuperAdmin);

async function getPlacesApiKey(): Promise<string> {
  const row = await prisma.globalSetting.findUnique({ where: { section: "google" } });
  if (!row) return "";
  return (JSON.parse(row.data) as Record<string, string>).apiKey || "";
}

function httpsGet(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    https.get(url, r => {
      let d = ""; r.on("data", c => d += c); r.on("end", () => resolve(d)); r.on("error", reject);
    }).on("error", reject);
  });
}

// GET /api/superadmin/places/search?q=...
router.get("/search", asyncHandler(async (req: AuthRequest, res: Response) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.json({ success: true, data: [] });

  const apiKey = await getPlacesApiKey();
  if (!apiKey) return res.status(400).json({ success: false, error: "Google Places API key not configured in SuperAdmin Settings → Google" });

  const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(q)}&types=establishment&key=${apiKey}`;
  const json = JSON.parse(await httpsGet(url));

  if (json.status !== "OK" && json.status !== "ZERO_RESULTS") {
    return res.status(400).json({ success: false, error: `Google API: ${json.status} — ${json.error_message || ""}` });
  }

  const predictions = (json.predictions || []).map((p: any) => ({
    placeId:       p.place_id,
    description:   p.description,
    mainText:      p.structured_formatting?.main_text || p.description,
    secondaryText: p.structured_formatting?.secondary_text || "",
  }));

  return res.json({ success: true, data: predictions });
}));

// GET /api/superadmin/places/details/:placeId
router.get("/details/:placeId", asyncHandler(async (req: AuthRequest, res: Response) => {
  const apiKey = await getPlacesApiKey();
  if (!apiKey) return res.status(400).json({ success: false, error: "Google Places API key not configured in SuperAdmin Settings → Google" });

  const fields = "name,formatted_address,formatted_phone_number,website,address_components,types";
  const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${req.params.placeId}&fields=${fields}&key=${apiKey}`;
  const json = JSON.parse(await httpsGet(url));

  if (json.status !== "OK") {
    return res.status(400).json({ success: false, error: `Google API: ${json.status}` });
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
      placeId:      req.params.placeId,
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

export default router;
