terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.23"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.12"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.0"
    }
  }

  # Remote state in S3 — create the bucket manually once before terraform init
  # aws s3 mb s3://eventflow-terraform-state --region ap-south-1
  # aws dynamodb create-table \
  #   --table-name eventflow-terraform-locks \
  #   --attribute-definitions AttributeName=LockID,AttributeType=S \
  #   --key-schema AttributeName=LockID,KeyType=HASH \
  #   --billing-mode PAY_PER_REQUEST \
  #   --region ap-south-1
  backend "s3" {
    bucket         = "eventflow-terraform-state"
    key            = "terraform/state/eventflow.tfstate"
    region         = "ap-south-1"
    encrypt        = true
    dynamodb_table = "eventflow-terraform-locks"  # prevents concurrent applies
  }
}

# ── AWS Provider ──────────────────────────────────────────────────────────────
provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "eventflow"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}

# ── Kubernetes provider (uses EKS cluster auth) ───────────────────────────────
provider "kubernetes" {
  host                   = module.eks.cluster_endpoint
  cluster_ca_certificate = base64decode(module.eks.cluster_certificate_authority_data)
  token                  = data.aws_eks_cluster_auth.cluster.token
}

# ── Helm provider (for nginx-ingress, cert-manager installs) ─────────────────
provider "helm" {
  kubernetes {
    host                   = module.eks.cluster_endpoint
    cluster_ca_certificate = base64decode(module.eks.cluster_certificate_authority_data)
    token                  = data.aws_eks_cluster_auth.cluster.token
  }
}

data "aws_eks_cluster_auth" "cluster" {
  name = module.eks.cluster_name
}

data "aws_availability_zones" "available" {
  state = "available"
}
