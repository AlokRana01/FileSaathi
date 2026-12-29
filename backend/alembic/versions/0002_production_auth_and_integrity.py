"""Add authentication, refresh sessions, job retry columns, citation SET NULL, and performance indexes

Revision ID: 0002_auth_and_integrity
Revises: 0001_initial_schema
Create Date: 2026-12-02
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0002_auth_and_integrity"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    is_sqlite = bind.dialect.name == "sqlite"

    # 1. User auth fields
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("password_hash", sa.String(length=255), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("role", sa.String(length=32), nullable=False, server_default="user"))
        batch_op.add_column(sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()))
        batch_op.add_column(sa.Column("token_version", sa.Integer(), nullable=False, server_default="1"))
        batch_op.create_index("ix_users_email", ["email"], unique=True)

    # 2. Refresh sessions table
    op.create_table(
        "refresh_sessions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_refresh_sessions_user_id", "refresh_sessions", ["user_id"])
    op.create_index("ix_refresh_sessions_expires_at", "refresh_sessions", ["expires_at"])

    # 3. Document deduplication unique index & user/date index
    if is_sqlite:
        with op.batch_alter_table("documents") as batch_op:
            batch_op.drop_index("ix_documents_user_sha256")
            batch_op.create_unique_constraint("uq_documents_user_sha256", ["user_id", "sha256_hash"])
            batch_op.create_index("ix_documents_user_created", ["user_id", "created_at"])
    else:
        op.drop_index("ix_documents_user_sha256", table_name="documents")
        op.create_unique_constraint("uq_documents_user_sha256", "documents", ["user_id", "sha256_hash"])
        op.create_index("ix_documents_user_created", "documents", ["user_id", "created_at"])

    # 4. Processing job retry tracking & indexes
    with op.batch_alter_table("processing_jobs") as batch_op:
        batch_op.add_column(sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="3"))
        batch_op.add_column(
            sa.Column(
                "updated_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            )
        )
        batch_op.create_index("ix_jobs_doc_started", ["document_id", "started_at"])
        batch_op.create_index("ix_jobs_status_started", ["status", "started_at"])

    # 5. Conversation, Message, ExportHistory indexes
    op.create_index("ix_conversations_user_updated", "conversations", ["user_id", "updated_at"])
    op.create_index("ix_messages_conv_created", "chat_messages", ["conversation_id", "created_at"])
    op.create_index("ix_exports_user_created", "export_history", ["user_id", "created_at"])

    # 6. CitationRecord: preserve historical citations when referenced Document is deleted (SET NULL)
    with op.batch_alter_table("citation_records") as batch_op:
        batch_op.alter_column("document_id", existing_type=sa.String(length=36), nullable=True)
        if not is_sqlite:
            # Recreate FK cleanly with ON DELETE SET NULL on Postgres
            batch_op.drop_constraint("citation_records_document_id_fkey", type_="foreignkey")
            batch_op.create_foreign_key(
                "citation_records_document_id_fkey",
                "documents",
                ["document_id"],
                ["id"],
                ondelete="SET NULL",
            )
        batch_op.create_index("ix_citations_message_id", ["message_id"])
        batch_op.create_index("ix_citations_document_id", ["document_id"])


def downgrade() -> None:
    bind = op.get_bind()
    is_sqlite = bind.dialect.name == "sqlite"

    with op.batch_alter_table("citation_records") as batch_op:
        batch_op.drop_index("ix_citations_document_id")
        batch_op.drop_index("ix_citations_message_id")
        if not is_sqlite:
            batch_op.drop_constraint("citation_records_document_id_fkey", type_="foreignkey")
            batch_op.create_foreign_key(
                "citation_records_document_id_fkey",
                "documents",
                ["document_id"],
                ["id"],
                ondelete="CASCADE",
            )
        batch_op.alter_column("document_id", existing_type=sa.String(length=36), nullable=False)

    op.drop_index("ix_exports_user_created", table_name="export_history")
    op.drop_index("ix_messages_conv_created", table_name="chat_messages")
    op.drop_index("ix_conversations_user_updated", table_name="conversations")

    with op.batch_alter_table("processing_jobs") as batch_op:
        batch_op.drop_index("ix_jobs_status_started")
        batch_op.drop_index("ix_jobs_doc_started")
        batch_op.drop_column("updated_at")
        batch_op.drop_column("max_attempts")
        batch_op.drop_column("attempt_count")

    if is_sqlite:
        with op.batch_alter_table("documents") as batch_op:
            batch_op.drop_index("ix_documents_user_created")
            batch_op.drop_constraint("uq_documents_user_sha256", type_="unique")
            batch_op.create_index("ix_documents_user_sha256", ["user_id", "sha256_hash"])
    else:
        op.drop_index("ix_documents_user_created", table_name="documents")
        op.drop_constraint("uq_documents_user_sha256", "documents", type_="unique")
        op.create_index("ix_documents_user_sha256", "documents", ["user_id", "sha256_hash"])

    op.drop_index("ix_refresh_sessions_expires_at", table_name="refresh_sessions")
    op.drop_index("ix_refresh_sessions_user_id", table_name="refresh_sessions")
    op.drop_table("refresh_sessions")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_index("ix_users_email")
        batch_op.drop_column("token_version")
        batch_op.drop_column("is_active")
        batch_op.drop_column("role")
        batch_op.drop_column("password_hash")
