// @ts-check
import { appRoot } from "@prisma/composer";
import devonBrowserService from "./service.mjs";
import devonAiApiService from "./devon-ai-api/service.mjs";

export default appRoot("tns", ({ provision }) => {
  provision(devonBrowserService, { id: "devonbrowser" });
  provision(devonAiApiService, { id: "devonaiapi" });
});
