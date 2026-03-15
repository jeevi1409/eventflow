# ── Security Group: DocumentDB ────────────────────────────────────────────────
resource "aws_security_group" "docdb" {
  name        = "${var.project_name}-docdb-sg"
  description = "Allow MongoDB traffic from EKS worker nodes only"
  vpc_id      = aws_vpc.main.id

  ingress {
    description     = "MongoDB from EKS nodes"
    from_port       = 27017
    to_port         = 27017
    protocol        = "tcp"
    security_groups = [aws_security_group.eks_nodes.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "${var.project_name}-docdb-sg" }
}

# ── DocumentDB Subnet Group ───────────────────────────────────────────────────
resource "aws_docdb_subnet_group" "main" {
  name        = "${var.project_name}-docdb-subnet-group"
  subnet_ids  = aws_subnet.private[*].id
  description = "DocumentDB subnet group for EventFlow"

  tags = { Name = "${var.project_name}-docdb-subnet-group" }
}

# ── DocumentDB Cluster Parameter Group ───────────────────────────────────────
resource "aws_docdb_cluster_parameter_group" "main" {
  family      = "docdb5.0"
  name        = "${var.project_name}-docdb-params"
  description = "EventFlow DocumentDB parameter group"

  parameter {
    name  = "tls"
    value = "disabled"   # set "enabled" in production with proper cert handling
  }
}

# ── DocumentDB Cluster ────────────────────────────────────────────────────────
resource "aws_docdb_cluster" "main" {
  cluster_identifier      = "${var.project_name}-docdb"
  engine                  = "docdb"
  engine_version          = "5.0.0"
  master_username         = var.docdb_master_username
  master_password         = var.docdb_master_password
  db_subnet_group_name    = aws_docdb_subnet_group.main.name
  vpc_security_group_ids  = [aws_security_group.docdb.id]
  db_cluster_parameter_group_name = aws_docdb_cluster_parameter_group.main.name

  # Storage encryption
  storage_encrypted = true
  kms_key_id        = aws_kms_key.docdb.arn

  # Backup
  backup_retention_period   = 7
  preferred_backup_window   = "02:00-03:00"
  skip_final_snapshot       = var.environment != "production"
  final_snapshot_identifier = "${var.project_name}-docdb-final-${formatdate("YYYYMMDD", timestamp())}"

  # Maintenance
  preferred_maintenance_window   = "sun:04:00-sun:05:00"
  apply_immediately              = var.environment != "production"

  deletion_protection = var.environment == "production"

  tags = { Name = "${var.project_name}-docdb-cluster" }
}

# ── DocumentDB Instances ──────────────────────────────────────────────────────
resource "aws_docdb_cluster_instance" "main" {
  count              = var.docdb_instance_count
  identifier         = "${var.project_name}-docdb-${count.index + 1}"
  cluster_identifier = aws_docdb_cluster.main.id
  instance_class     = var.docdb_instance_class

  tags = { Name = "${var.project_name}-docdb-instance-${count.index + 1}" }
}

# ── KMS Key for DocumentDB ────────────────────────────────────────────────────
resource "aws_kms_key" "docdb" {
  description             = "DocumentDB encryption key"
  deletion_window_in_days = 7
  enable_key_rotation     = true
  tags                    = { Name = "${var.project_name}-docdb-kms" }
}

resource "aws_kms_alias" "docdb" {
  name          = "alias/${var.project_name}-docdb"
  target_key_id = aws_kms_key.docdb.key_id
}

# ── Store DocumentDB connection string in Secrets Manager ────────────────────
resource "aws_secretsmanager_secret" "docdb_uri" {
  name                    = "${var.project_name}/docdb/uri"
  description             = "MongoDB-compatible connection URI for DocumentDB"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "docdb_uri" {
  secret_id = aws_secretsmanager_secret.docdb_uri.id
  secret_string = jsonencode({
    MONGO_URI = "mongodb://${var.docdb_master_username}:${var.docdb_master_password}@${aws_docdb_cluster.main.endpoint}:27017/eventflow?retryWrites=false"
  })

  depends_on = [aws_docdb_cluster.main]
}
