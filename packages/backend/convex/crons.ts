import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
	"cleanup old notifications",
	{ hourUTC: 3, minuteUTC: 0 },
	internal.notifications.cleanupOld
);

export default crons;
