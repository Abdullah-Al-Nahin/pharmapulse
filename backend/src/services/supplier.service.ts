import { prisma } from '../server';

export class SupplierService {
  static async getAllSuppliers() {
    return prisma.supplier.findMany();
  }

  static async getSupplierById(id: string) {
    return prisma.supplier.findUnique({
      where: { id },
    });
  }

  static async createSupplier(data: any) {
    // Guard against legacy/duplicate calls that omit companyName for an already-registered agent
    if (!data?.companyName && data?.name) {
      const existingWithCompany = await prisma.supplier.findFirst({
        where: {
          name: { equals: String(data.name).trim(), mode: 'insensitive' },
          companyName: { not: null },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (existingWithCompany) {
        return existingWithCompany;
      }
    }
    return prisma.supplier.create({
      data,
    });
  }

  static async updateSupplier(id: string, data: any) {
    return prisma.supplier.update({
      where: { id },
      data,
    });
  }
}
