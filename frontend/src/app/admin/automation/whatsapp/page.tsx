"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, BellRing, Building2, MessageSquare, RefreshCw, Send, ShoppingCart, Sprout, UserCheck } from "lucide-react";

import { AppShell } from "@/components/layouts/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { KpiCard } from "@/components/shared/kpi-card";
import { RouteGuard } from "@/components/shared/route-guard";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { whatsappService } from "@/services/whatsapp.service";
import { cn } from "@/lib/utils";

export default function AdminWhatsAppInboxPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("automation.manage");
  const queryClient = useQueryClient();

  const [contactFilter, setContactFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(null);
  const [replyBody, setReplyBody] = React.useState("");
  const [messageType, setMessageType] = React.useState<"text" | "template">("text");
  const [templateName, setTemplateName] = React.useState("asl_general_update");
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  const convsQuery = useQuery({
    queryKey: ["whatsapp-conversations", contactFilter, search],
    queryFn: () =>
      whatsappService.listConversations({
        contact_type: contactFilter || undefined,
        search: search || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ["whatsapp-conversation-detail", selectedConvId],
    queryFn: () => whatsappService.getConversation(selectedConvId!),
    enabled: Boolean(selectedConvId),
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      whatsappService.sendMessage(selectedConvId!, {
        body: replyBody,
        message_type: messageType,
        template_name: messageType === "template" ? templateName : null,
      }),
    onSuccess: () => {
      setReplyBody("");
      setStatusMsg(null);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversation-detail", selectedConvId] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const retryMutation = useMutation({
    mutationFn: (messageId: string) => whatsappService.retryMessage(messageId),
    onSuccess: () => {
      setStatusMsg(null);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversation-detail", selectedConvId] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const consentMutation = useMutation({
    mutationFn: (optedIn: boolean) => whatsappService.updateConsent(selectedConvId!, optedIn),
    onSuccess: () => {
      setStatusMsg(null);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversation-detail", selectedConvId] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const remindersMutation = useMutation({
    mutationFn: () => whatsappService.sendPoReminders(),
    onSuccess: (res) => {
      setStatusMsg(
        `Dispatched PO reminders: ${res.sent_count} sent, ${res.failed_count} failed.`
      );
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const conversations = convsQuery.data?.data ?? [];
  const detail = detailQuery.data;

  return (
    <RouteGuard requiredPermissions={["automation.read"]}>
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">WhatsApp Communication Inbox</h1>
              <p className="text-sm text-muted-foreground">
                View farmer &amp; customer messages, send template replies, and create orders.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canManage ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => remindersMutation.mutate()}
                  disabled={remindersMutation.isPending}
                >
                  <BellRing className="mr-1.5 h-3.5 w-3.5" />
                  Send PO Reminders
                </Button>
              ) : null}
              <Link href="/admin/automation/settings">
                <Button size="sm" variant="outline">
                  Automation Settings
                </Button>
              </Link>
            </div>
          </div>

          {statusMsg ? (
            <div className="rounded-md border border-primary/30 bg-primary/5 px-4 py-2 text-sm">
              {statusMsg}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Conversations"
              value={conversations.length}
              icon={MessageSquare}
              variant="hero"
            />
            <KpiCard
              label="Farmers"
              value={conversations.filter((c) => c.contact_type === "farmer").length}
              icon={Sprout}
              theme="green"
            />
            <KpiCard
              label="Customers"
              value={conversations.filter((c) => c.contact_type === "customer").length}
              icon={Building2}
              theme="blue"
            />
            <KpiCard
              label="Unread Messages"
              value={conversations.reduce((acc, c) => acc + (c.unread_count ?? 0), 0)}
              icon={AlertCircle}
              theme="amber"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-1">
              <CardHeader className="space-y-2">
                <CardTitle className="text-base">Conversations</CardTitle>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search phone or name..."
                />
                <select
                  value={contactFilter}
                  onChange={(e) => setContactFilter(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                >
                  <option value="">All Contacts</option>
                  <option value="farmer">Farmers</option>
                  <option value="customer">Customers</option>
                  <option value="unknown">Unknown</option>
                </select>
              </CardHeader>
              <CardContent className="divide-y p-0">
                {conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedConvId(c.id)}
                    className={cn(
                      "w-full px-4 py-3 text-left transition-colors hover:bg-muted/50",
                      selectedConvId === c.id ? "bg-muted" : undefined
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm">
                        {c.display_name ?? c.phone_number}
                      </span>
                      <div className="flex items-center gap-1">
                        {c.has_failed_messages ? (
                          <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                        ) : null}
                        {c.unread_count > 0 ? (
                          <StatusBadge variant="default">{c.unread_count}</StatusBadge>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground">
                      <span>{c.phone_number}</span>
                      <span className="capitalize">{c.contact_type}</span>
                    </div>
                    {c.last_message_preview ? (
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {c.last_message_preview}
                      </div>
                    ) : null}
                  </button>
                ))}
                {!convsQuery.isLoading && conversations.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                    No WhatsApp conversations yet.
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              {detail ? (
                <>
                  <CardHeader className="flex flex-col gap-3 border-b sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-base">
                        {detail.conversation.display_name ?? detail.conversation.phone_number}
                      </CardTitle>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{detail.conversation.phone_number}</span>
                        <StatusBadge variant="neutral">
                          {detail.conversation.contact_type}
                        </StatusBadge>
                        <StatusBadge
                          variant={detail.conversation.opted_in ? "success" : "destructive"}
                        >
                          {detail.conversation.opted_in ? "Opted In" : "Opted Out"}
                        </StatusBadge>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {detail.conversation.farmer_id ? (
                        <Link href={`/admin/farmers/${detail.conversation.farmer_id}`}>
                          <Button size="sm" variant="outline">
                            <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                            Farmer Profile
                          </Button>
                        </Link>
                      ) : null}
                      {detail.conversation.customer_id ? (
                        <>
                          <Link href={`/admin/customers/${detail.conversation.customer_id}`}>
                            <Button size="sm" variant="outline">
                              Customer Profile
                            </Button>
                          </Link>
                          <Link href="/admin/orders/new">
                            <Button size="sm" variant="outline">
                              <ShoppingCart className="mr-1.5 h-3.5 w-3.5" />
                              Create Order
                            </Button>
                          </Link>
                        </>
                      ) : null}
                      {canManage ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => consentMutation.mutate(!detail.conversation.opted_in)}
                        >
                          {detail.conversation.opted_in ? "Opt Out" : "Opt In"}
                        </Button>
                      ) : null}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4 pt-4">
                    <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
                      {detail.messages.map((m) => (
                        <div
                          key={m.id}
                          className={cn(
                            "flex flex-col rounded-lg p-3 text-sm",
                            m.direction === "outbound"
                              ? "ml-8 bg-primary/10"
                              : "mr-8 bg-muted"
                          )}
                        >
                          <div className="whitespace-pre-line">{m.body}</div>
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span>
                              {m.direction} · {m.message_type} ·{" "}
                              <strong
                                className={
                                  m.status === "failed" ? "text-destructive" : "text-foreground"
                                }
                              >
                                {m.status}
                              </strong>
                              {m.error_message ? ` (${m.error_message})` : ""}
                            </span>
                            <div className="flex items-center gap-2">
                              {m.related_po_id ? (
                                <Link
                                  href={`/admin/procurement/purchase-orders/${m.related_po_id}`}
                                  className="text-primary underline"
                                >
                                  View PO
                                </Link>
                              ) : null}
                              {m.related_order_id ? (
                                <Link
                                  href={`/admin/orders/${m.related_order_id}`}
                                  className="text-primary underline"
                                >
                                  View Order
                                </Link>
                              ) : null}
                              {canManage && m.status === "failed" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-6 px-2 text-xs"
                                  onClick={() => retryMutation.mutate(m.id)}
                                >
                                  <RefreshCw className="mr-1 h-3 w-3" />
                                  Retry
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {canManage ? (
                      <div className="space-y-2 border-t pt-3">
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={messageType}
                            onChange={(e) =>
                              setMessageType(e.target.value as "text" | "template")
                            }
                            className="flex h-9 rounded-md border border-input bg-background px-2 text-xs"
                          >
                            <option value="text">Session Text (24h window)</option>
                            <option value="template">Approved Template</option>
                          </select>
                          {messageType === "template" ? (
                            <Input
                              value={templateName}
                              onChange={(e) => setTemplateName(e.target.value)}
                              placeholder="Template name"
                              className="h-9 w-56 text-xs"
                            />
                          ) : null}
                        </div>
                        <div className="flex gap-2">
                          <Input
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            placeholder="Type WhatsApp message..."
                          />
                          <Button
                            size="sm"
                            onClick={() => sendMutation.mutate()}
                            disabled={!replyBody.trim() || sendMutation.isPending}
                          >
                            <Send className="mr-1.5 h-3.5 w-3.5" />
                            Send
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </>
              ) : (
                <CardContent className="py-16 text-center text-sm text-muted-foreground">
                  Select a conversation from the left to view messages and reply.
                </CardContent>
              )}
            </Card>
          </div>
        </div>
      </AppShell>
    </RouteGuard>
  );
}
