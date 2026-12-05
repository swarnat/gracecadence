import { z } from "zod";

export const id = z.uuid();
export const name = z.string().trim().min(1).max(150);
export const longText = z.string().max(10000);
export const revision = z.number().int().min(0).max(2147483646);
export const instant = z.iso.datetime({ offset: true });
export const shortText = z.string().trim().max(300);
export const token = z.string().min(32).max(128);
export const email = z.email().max(254).toLowerCase();
export const date = z.iso.date();
