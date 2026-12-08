import z from "zod";
import { protectedProcedure } from "../../context";
import { aiProcedure } from "../billing/ai-procedure";
import { isAgentEnvironmentUnavailable, throwUnavailable } from "./routing";
import { agentService } from "./service";

export const threadsRouter = {
	list: protectedProcedure
		.route({
			method: "GET",
			path: "/agent/threads",
			tags: ["Agent"],
			operationId: "listAgentThreads",
			summary: "List agent threads",
		})
		.handler(async ({ context }) => {
			try {
				return await agentService.threads.list({ userId: context.user.id });
			} catch (error) {
				if (isAgentEnvironmentUnavailable(error)) throwUnavailable();
				throw error;
			}
		}),

	create: aiProcedure
		.route({
			method: "POST",
			path: "/agent/threads",
			tags: ["Agent"],
			operationId: "createAgentThread",
			summary: "Create agent thread",
		})
		.input(
			z
				.object({
					sourceResumeId: z.string().optional(),
					workingResumeId: z.string().optional(),
				})
				.refine((input) => !(input.sourceResumeId && input.workingResumeId), {
					message: "Choose either a source resume or an existing working resume.",
				}),
		)
		.handler(async ({ context, input }) => {
			try {
				return await agentService.threads.create({
					userId: context.user.id,
					locale: context.locale,
					...(input.sourceResumeId ? { sourceResumeId: input.sourceResumeId } : {}),
					...(input.workingResumeId ? { workingResumeId: input.workingResumeId } : {}),
				});
			} catch (error) {
				if (isAgentEnvironmentUnavailable(error)) throwUnavailable();
				throw error;
			}
		}),

	get: protectedProcedure
		.route({
			method: "GET",
			path: "/agent/threads/{id}",
			tags: ["Agent"],
			operationId: "getAgentThread",
			summary: "Get agent thread",
		})
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			try {
				return await agentService.threads.get({ id: input.id, userId: context.user.id });
			} catch (error) {
				if (isAgentEnvironmentUnavailable(error)) throwUnavailable();
				throw error;
			}
		}),

	archive: protectedProcedure
		.route({
			method: "POST",
			path: "/agent/threads/{id}/archive",
			tags: ["Agent"],
			operationId: "archiveAgentThread",
			summary: "Archive agent thread",
		})
		.input(z.object({ id: z.string() }))
		.output(z.void())
		.handler(async ({ context, input }) => {
			try {
				await agentService.threads.archive({ id: input.id, userId: context.user.id });
			} catch (error) {
				if (isAgentEnvironmentUnavailable(error)) throwUnavailable();
				throw error;
			}
		}),

	discard: protectedProcedure
		.route({
			method: "POST",
			path: "/agent/threads/{id}/discard",
			tags: ["Agent"],
			operationId: "discardEmptyAgentThread",
			summary: "Delete an agent thread nobody wrote in",
			description:
				"Deletes the thread only while it has no messages and no run in progress, so leaving an empty chat leaves nothing behind. A thread with messages is kept and the response says so.",
		})
		.input(z.object({ id: z.string() }))
		.output(z.object({ discarded: z.boolean() }))
		.handler(async ({ context, input }) => {
			try {
				return await agentService.threads.discard({ id: input.id, userId: context.user.id });
			} catch (error) {
				if (isAgentEnvironmentUnavailable(error)) throwUnavailable();
				throw error;
			}
		}),

	delete: protectedProcedure
		.route({
			method: "DELETE",
			path: "/agent/threads/{id}",
			tags: ["Agent"],
			operationId: "deleteAgentThread",
			summary: "Delete agent thread",
		})
		.input(z.object({ id: z.string() }))
		.output(z.void())
		.handler(async ({ context, input }) => {
			try {
				await agentService.threads.delete({ id: input.id, userId: context.user.id });
			} catch (error) {
				if (isAgentEnvironmentUnavailable(error)) throwUnavailable();
				throw error;
			}
		}),
};
