variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "ap-south-1"   # Mumbai — closest to Chennai
}

variable "project_name" {
  description = "Short project name used in all resource names"
  type        = string
  default     = "eventflow"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "production"
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "Must be 'staging' or 'production'."
  }
}

# ── Networking ────────────────────────────────────────────────────────────────
variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets (one per AZ)"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets (one per AZ)"
  type        = list(string)
  default     = ["10.0.101.0/24", "10.0.102.0/24", "10.0.103.0/24"]
}

# ── EKS ───────────────────────────────────────────────────────────────────────
variable "cluster_version" {
  description = "Kubernetes version for EKS"
  type        = string
  default     = "1.29"
}

variable "node_instance_type" {
  description = "EC2 instance type for EKS worker nodes"
  type        = string
  default     = "t3.medium"   # 2 vCPU, 4 GB RAM — good for dev/prod
}

variable "node_min_size" {
  description = "Minimum nodes in the node group"
  type        = number
  default     = 1
}

variable "node_max_size" {
  description = "Maximum nodes in the node group"
  type        = number
  default     = 5
}

variable "node_desired_size" {
  description = "Desired nodes at launch"
  type        = number
  default     = 2
}

# ── ECR ───────────────────────────────────────────────────────────────────────
variable "ecr_image_retention_count" {
  description = "Number of Docker images to keep per ECR repo"
  type        = number
  default     = 10
}

# ── DocumentDB (MongoDB-compatible) ──────────────────────────────────────────
variable "docdb_instance_class" {
  description = "DocumentDB instance class"
  type        = string
  default     = "db.t3.medium"
}

variable "docdb_instance_count" {
  description = "Number of DocumentDB instances"
  type        = number
  default     = 1   # set to 2 for production HA
}

variable "docdb_master_username" {
  description = "DocumentDB master username"
  type        = string
  default     = "eventflow_admin"
  sensitive   = true
}

variable "docdb_master_password" {
  description = "DocumentDB master password (min 8 chars)"
  type        = string
  sensitive   = true
}
