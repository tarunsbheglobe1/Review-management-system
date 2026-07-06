import { prisma } from "../lib/prisma";
import { randomUUID } from "crypto";

export interface Property {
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

export class PropertyService {
  static async getAll(businessId: string): Promise<Property[]> {
    const row = await prisma.settings.findFirst({ where: { businessId, section: "properties" } });
    return row ? (JSON.parse(row.data) as Property[]) : [];
  }

  static async save(businessId: string, props: Property[]): Promise<void> {
    const existing = await prisma.settings.findFirst({ where: { businessId, section: "properties" } });
    if (existing) {
      await prisma.settings.update({ where: { id: existing.id }, data: { data: JSON.stringify(props) } });
    } else {
      await prisma.settings.create({ data: { businessId, section: "properties", data: JSON.stringify(props) } });
    }
  }

  static async getActiveId(businessId: string): Promise<string | null> {
    const row = await prisma.settings.findFirst({ where: { businessId, section: "active_property" } });
    return row ? (JSON.parse(row.data) as { id: string }).id : null;
  }

  static async setActiveId(businessId: string, id: string): Promise<void> {
    const existing = await prisma.settings.findFirst({ where: { businessId, section: "active_property" } });
    if (existing) {
      await prisma.settings.update({ where: { id: existing.id }, data: { data: JSON.stringify({ id }) } });
    } else {
      await prisma.settings.create({ data: { businessId, section: "active_property", data: JSON.stringify({ id }) } });
    }
  }

  static async create(businessId: string, body: Partial<Property>): Promise<Property> {
    const props = await PropertyService.getAll(businessId);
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
    await PropertyService.save(businessId, props);
    if (props.length === 1) await PropertyService.setActiveId(businessId, newProp.id);
    return newProp;
  }

  static async update(businessId: string, id: string, body: Partial<Property>): Promise<Property | null> {
    const props = await PropertyService.getAll(businessId);
    const idx = props.findIndex(p => p.id === id);
    if (idx === -1) return null;
    props[idx] = { ...props[idx], ...body, id: props[idx].id };
    await PropertyService.save(businessId, props);
    return props[idx];
  }

  static async delete(businessId: string, id: string): Promise<Property | null> {
    const props = await PropertyService.getAll(businessId);
    const idx = props.findIndex(p => p.id === id);
    if (idx === -1) return null;
    const removed = props.splice(idx, 1)[0];
    await PropertyService.save(businessId, props);
    const activeId = await PropertyService.getActiveId(businessId);
    if (activeId === removed.id && props.length > 0) await PropertyService.setActiveId(businessId, props[0].id);
    return removed;
  }
}
