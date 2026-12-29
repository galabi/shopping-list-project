import { createApiFromEnv } from "../../server/from-env.ts";

export default createApiFromEnv(process.env);

export const config = { path: "/api/*" };
