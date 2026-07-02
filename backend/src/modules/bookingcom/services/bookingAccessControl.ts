import { AuthRequest } from "../../../middleware/auth";
import * as accessRepo from "../repositories/userPropertyAccessRepository";

// OWNER always sees every property in their tenant. Every other role
// (ADMIN/MANAGER/RECEPTION/etc.) is restricted to properties explicitly
// granted via UserPropertyAccess — empty by default, i.e. "no access" until
// an OWNER assigns properties on the settings screen.

export interface HotelScope {
  unrestricted: boolean;
  hotelIds: string[];
}

export class HotelAccessError extends Error {
  constructor(message = "You do not have access to this property.") {
    super(message);
    this.name = "HotelAccessError";
  }
}

export async function resolveHotelScope(req: AuthRequest): Promise<HotelScope> {
  if (req.user?.role === "OWNER") {
    return { unrestricted: true, hotelIds: [] };
  }
  const hotelIds = await accessRepo.getAssignedHotelIds(req.user!.id, req.businessId!);
  return { unrestricted: false, hotelIds };
}

export async function assertHotelAccessible(req: AuthRequest, hotelId: string): Promise<void> {
  const scope = await resolveHotelScope(req);
  if (scope.unrestricted) return;
  if (!scope.hotelIds.includes(hotelId)) {
    throw new HotelAccessError();
  }
}
