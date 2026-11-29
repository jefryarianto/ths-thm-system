'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import apiClient from '@/lib/api-client';
import { memberChangeSummary } from '@/components/approvals/member-change-diff';
import { CheckCircle, XCircle, Clock, AlertTriangle } from 'lucide-react';
import { PermissionGuard } from '@/components/auth/permission-guard';
import PageContainer from '@/components/ui/page-container';
import PageHeader from '@/components/ui/page-header';
import SummaryBar from '@/components/ui/summary-bar';
import { SmallLogoSpinner } from '@/components/ui/logo-spinner';

interface ApprovalLevel {
  status: string;
  approvalLevel?: { name: string };
}

interface ApprovalRequest {
  id: string;
  requestType: string;
  itemId: string;
  createdAt: string;
  levels?: ApprovalLevel[];
  payload?: unknown;
}

const statusColors: Record<string, string> = {
  approved: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
  pending: 'bg-yellow-100 text-yellow-700',
};

export default function ApprovalsPage() {
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchPending = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/approvals/pending');
      if (data.success) setRequests(data.data || []);
    } catch {
      /* ignore */
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchPending();
  }, [fetchPending]);

  const handleAction = async (id: string, action: 'approve' | 'reject') => {
    setActionLoading(`${id}-${action}`);
    try {
      await apiClient.post(`/approvals/${id}/${action}`);
      setRequests((prev) => prev.filter((r) => r.id !== id));
    } catch {
      /* ignore */
    }
    setActionLoading(null);
  };

  return (
    <PermissionGuard module="approvals" action="view">
      <PageContainer>
        <PageHeader title="Persetujuan" onRefresh={fetchPending} />

        <SummaryBar
          icon={Clock}
          label="Menunggu Persetujuan"
          total={requests.length}
          onRefresh={fetchPending}
        />

        {loading ? (
          <div className="space-y-3" role="status" aria-label="Memuat pengajuan">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="p-5 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 animate-pulse"
              >
                <div className="flex justify-between items-start gap-4">
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="h-5 w-24 bg-gray-200 dark:bg-gray-700 rounded-full" />
                    <div className="h-3.5 w-40 bg-gray-200 dark:bg-gray-700 rounded" />
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <div className="h-9 w-24 bg-gray-200 dark:bg-gray-700 rounded-lg" />
                    <div className="h-9 w-24 bg-gray-200 dark:bg-gray-700 rounded-lg" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : requests.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <CheckCircle size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-lg font-medium">Tidak ada pengajuan yang menunggu</p>
            <p className="text-sm text-gray-400 mt-1">Semua pengajuan telah diproses</p>
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((req) => {
              const changeSummary = memberChangeSummary(req.payload);
              return (
              <div
                key={req.id}
                data-testid="approval-card"
                className="p-5 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 hover:shadow-md transition-shadow"
              >
                <div className="flex justify-between items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2.5 py-1 bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 text-xs rounded-full font-medium">
                        {req.requestType}
                      </span>
                      <span className="text-xs text-gray-400">
                        Diajukan:{' '}
                        {new Date(req.createdAt).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'long',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-mono">
                      ID: {req.itemId}
                    </p>
                    {changeSummary && (
                      <p className="text-sm font-medium text-amber-700 dark:text-amber-400 mt-1">
                        {changeSummary}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {changeSummary ? (
                      <Link
                        href={`/approvals/${req.id}`}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
                      >
                        Lihat Perubahan
                      </Link>
                    ) : (
                      <>
                        <button
                          onClick={() => handleAction(req.id, 'approve')}
                          disabled={actionLoading === `${req.id}-approve`}
                          className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white rounded-lg text-sm font-medium transition-colors"
                        >
                          {actionLoading === `${req.id}-approve` ? (
                            <SmallLogoSpinner size={16} color="#fff" />
                          ) : (
                            <CheckCircle size={16} />
                          )}
                          Setujui
                        </button>
                        <button
                          onClick={() => handleAction(req.id, 'reject')}
                          disabled={actionLoading === `${req.id}-reject`}
                          className="flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white rounded-lg text-sm font-medium transition-colors"
                        >
                          {actionLoading === `${req.id}-reject` ? (
                            <SmallLogoSpinner size={16} color="#fff" />
                          ) : (
                            <XCircle size={16} />
                          )}
                          Tolak
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {req.levels && req.levels.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700">
                    <div className="flex flex-wrap gap-2">
                      {req.levels.map((l, i) => (
                        <div
                          key={i}
                          className={`flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-full ${
                            statusColors[l.status] || 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {l.status === 'approved' && <CheckCircle size={12} />}
                          {l.status === 'rejected' && <XCircle size={12} />}
                          {l.status === 'pending' && <AlertTriangle size={12} />}
                          <span>
                            {l.approvalLevel?.name || `Level ${i + 1}`}: {l.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}
      </PageContainer>
    </PermissionGuard>
  );
}
