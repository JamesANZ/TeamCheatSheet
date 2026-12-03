/**
 * @title Repair organisation domains
 * @notice Removes stored domains that are not a proven company mailbox, and keeps domains that match a sign-in address.
 */
import { repairContradictoryOrgDomains } from "../src/lib/neo4j/graph-repository.ts";

const result = await repairContradictoryOrgDomains();
console.log(JSON.stringify(result, null, 2));
