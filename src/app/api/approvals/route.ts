import { NextResponse } from "next/server";
import { describeApprovalGate } from "@/lib/approval-workflow";
import { approvals } from "@/lib/sample-data";

export async function GET() {
  return NextResponse.json({
    approvals: approvals.map((approval) => ({
      ...approval,
      gate: describeApprovalGate(approval)
    }))
  });
}
