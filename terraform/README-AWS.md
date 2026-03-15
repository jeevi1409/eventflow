# EventFlow — AWS Infrastructure Guide

Full AWS deployment: **EKS** (Kubernetes) + **ECR** (Docker registry) + **DocumentDB** (MongoDB-compatible) + **Secrets Manager** + **IAM OIDC** for GitHub Actions.

---

## AWS Architecture

```
                        ┌─────────────────────────────────────────────────────┐
                        │                   AWS ap-south-1                    │
                        │                                                     │
  Internet              │   ┌──────────────────────────────────────────────┐  │
  ─────────►  NLB  ─────┼──►│             VPC  10.0.0.0/16                │  │
                        │   │                                              │  │
                        │   │  Public Subnets  (NAT GW, Load Balancer)    │  │
                        │   │  ┌────────────┐  ┌────────────┐             │  │
                        │   │  │ 10.0.101.x │  │ 10.0.102.x │  ...        │  │
                        │   │  └────────────┘  └────────────┘             │  │
                        │   │           │ NAT Gateway                     │  │
                        │   │  Private Subnets (EKS Nodes, DocumentDB)    │  │
                        │   │  ┌────────────┐  ┌────────────┐             │  │
                        │   │  │  10.0.1.x  │  │  10.0.2.x  │  ...        │  │
                        │   │  │            │  │            │             │  │
                        │   │  │ EKS Nodes  │  │ EKS Nodes  │             │  │
                        │   │  │ ┌────────┐ │  │ ┌────────┐ │             │  │
                        │   │  │ │Backend │ │  │ │Frontend│ │             │  │
                        │   │  │ │Pods x2 │ │  │ │Pods x2 │ │             │  │
                        │   │  │ └────────┘ │  │ └────────┘ │             │  │
                        │   │  └────────────┘  └────────────┘             │  │
                        │   │                         │                   │  │
                        │   │         ┌───────────────┘                   │  │
                        │   │         ▼                                   │  │
                        │   │  ┌─────────────┐   ┌──────────────────┐    │  │
                        │   │  │ DocumentDB  │   │ Secrets Manager  │    │  │
                        │   │  │  (MongoDB)  │   │  MONGO_URI       │    │  │
                        │   │  └─────────────┘   │  JWT_SECRET      │    │  │
                        │   │                    └──────────────────┘    │  │
                        │   └──────────────────────────────────────────────┘  │
                        │                                                     │
                        │   ┌──────────┐   ┌─────────────────────────────┐   │
                        │   │   ECR    │   │     IAM / OIDC              │   │
                        │   │ Backend  │   │  GitHub Actions role        │   │
                        │   │ Frontend │   │  (no long-lived keys!)      │   │
                        │   └──────────┘   └─────────────────────────────┘   │
                        └─────────────────────────────────────────────────────┘
```

---

## What Terraform provisions

| Resource               | Service           | Details                                      |
|------------------------|-------------------|----------------------------------------------|
| VPC + Subnets          | VPC               | 3 public + 3 private subnets across 3 AZs    |
| Internet Gateway       | VPC               | Public internet access                       |
| NAT Gateway            | VPC               | Private nodes reach internet (pull images)   |
| EKS Cluster            | EKS               | Kubernetes 1.29, private nodes, KMS secrets  |
| Managed Node Group     | EKS               | t3.medium, autoscaling 1–5 nodes             |
| EKS Add-ons            | EKS               | CoreDNS, kube-proxy, VPC CNI, EBS CSI        |
| ECR Repositories       | ECR               | backend + frontend, CVE scanning, 10-image policy |
| DocumentDB Cluster     | DocumentDB        | MongoDB 5.0-compatible, encrypted, backups   |
| Secrets Manager        | Secrets Manager   | Stores MONGO_URI securely                    |
| KMS Keys               | KMS               | EKS secrets + DocumentDB encryption          |
| IAM OIDC Provider      | IAM               | GitHub Actions keyless auth                  |
| GitHub Actions IAM Role| IAM               | ECR push + EKS deploy permissions            |
| Nginx Ingress          | Helm / EKS        | NLB-backed ingress controller                |
| cert-manager           | Helm / EKS        | Auto-TLS via Let's Encrypt                   |
| metrics-server         | Helm / EKS        | Required for HPA autoscaling                 |

---

## Prerequisites

```bash
# Install required tools
brew install awscli terraform kubectl helm

# Configure AWS CLI
aws configure
# AWS Access Key ID:     [your key]
# AWS Secret Access Key: [your secret]
# Default region:        ap-south-1
# Default output:        json

# Verify
aws sts get-caller-identity
```

---

## Step-by-step deployment

### Step 1 — Bootstrap remote state (one-time only)

```bash
# Create S3 bucket for Terraform state
aws s3 mb s3://eventflow-terraform-state --region ap-south-1

# Enable versioning (lets you recover previous state)
aws s3api put-bucket-versioning \
  --bucket eventflow-terraform-state \
  --versioning-configuration Status=Enabled

# Enable server-side encryption
aws s3api put-bucket-encryption \
  --bucket eventflow-terraform-state \
  --server-side-encryption-configuration \
    '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

# Create DynamoDB table for state locking
aws dynamodb create-table \
  --table-name eventflow-terraform-locks \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region ap-south-1
```

### Step 2 — Configure and apply Terraform

```bash
cd terraform-aws

# Copy and fill in your values
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars — set docdb_master_password at minimum

# Initialise (downloads providers, connects to S3 backend)
terraform init

# Preview everything that will be created
terraform plan

# Apply — takes ~15 minutes (EKS cluster is slow to provision)
terraform apply

# Save the outputs — you'll need them
terraform output
```

### Step 3 — Configure kubectl

```bash
# Get the command from Terraform output
terraform output configure_kubectl

# Run it (example):
aws eks update-kubeconfig --region ap-south-1 --name eventflow-cluster

# Verify cluster access
kubectl get nodes
kubectl get namespaces
```

### Step 4 — Create Kubernetes secrets

```bash
# Get the DocumentDB endpoint from Terraform
DOCDB_ENDPOINT=$(terraform output -raw docdb_endpoint)

# Create the secrets in your cluster
kubectl create secret generic eventflow-secrets \
  --from-literal=MONGO_URI="mongodb://eventflow_admin:YOUR_PASSWORD@${DOCDB_ENDPOINT}:27017/eventflow?retryWrites=false" \
  --from-literal=JWT_SECRET="$(openssl rand -base64 48)" \
  --from-literal=SMTP_HOST="smtp.gmail.com" \
  --from-literal=SMTP_PORT="587" \
  --from-literal=SMTP_USER="you@gmail.com" \
  --from-literal=SMTP_PASS="your_app_password" \
  --from-literal=EMAIL_FROM="EventFlow <noreply@eventflow.com>" \
  -n eventflow
```

### Step 5 — Set up GitHub Actions

Go to **GitHub → Settings → Secrets and variables → Actions** and add:

| Secret                | Value                                              |
|-----------------------|----------------------------------------------------|
| `AWS_ROLE_TO_ASSUME`  | ARN from `terraform output github_actions_role_arn`|
| `ECR_BACKEND_URL`     | URL from `terraform output ecr_backend_url`        |
| `ECR_FRONTEND_URL`    | URL from `terraform output ecr_frontend_url`       |

> No AWS access keys needed — GitHub Actions authenticates via OIDC (keyless).
> Edit `iam.tf` and replace `YOUR_GITHUB_ORG/YOUR_REPO` with your actual repo before applying Terraform.

### Step 6 — Deploy the application

```bash
# Update k8s manifests to use ECR URLs
ECR_BACKEND=$(terraform output -raw ecr_backend_url)
ECR_FRONTEND=$(terraform output -raw ecr_frontend_url)

# Deploy manually (first time)
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/backend/
kubectl apply -f k8s/frontend/
kubectl apply -f k8s/ingress.yaml

# Watch pods come up
kubectl get pods -n eventflow -w

# Get the NLB hostname (use this for your DNS record)
kubectl get ingress eventflow-ingress -n eventflow
```

### Step 7 — Point your domain to the NLB

```bash
# Get the NLB hostname
NLB_HOSTNAME=$(kubectl get svc -n ingress-nginx \
  ingress-nginx-controller \
  -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

echo $NLB_HOSTNAME

# In your DNS provider (Route 53, Cloudflare, etc.):
# CNAME  eventflow.example.com      → $NLB_HOSTNAME
# CNAME  api.eventflow.example.com  → $NLB_HOSTNAME
```

---

## GitHub Actions pipeline flow (AWS)

```
Push to develop ──► lint ──► test ──► build+push to ECR ──► deploy to staging
Push to main    ──► lint ──► test ──► build+push to ECR ──► deploy to production
Pull Request    ──► lint ──► test  (no deploy)
```

Key difference from GCP version: uses **AWS OIDC** (`id-token: write`) so no AWS credentials are stored as GitHub secrets — the pipeline assumes a role directly.

---

## Useful commands

```bash
# View all EventFlow pods
kubectl get pods -n eventflow

# Stream backend logs
kubectl logs -f deployment/eventflow-backend -n eventflow

# Scale manually
kubectl scale deployment eventflow-backend --replicas=4 -n eventflow

# Check HPA status
kubectl get hpa -n eventflow

# Rollback a bad deploy
kubectl rollout undo deployment/eventflow-backend -n eventflow

# Exec into a backend pod
kubectl exec -it deployment/eventflow-backend -n eventflow -- sh

# View Kubernetes events (useful for debugging)
kubectl get events -n eventflow --sort-by='.lastTimestamp'

# Check DocumentDB connection from a pod
kubectl exec -it deployment/eventflow-backend -n eventflow -- \
  node -e "require('./config/db')"
```

---

## Cost estimate (ap-south-1 / Mumbai)

| Resource              | Spec            | ~Monthly cost (USD)  |
|-----------------------|-----------------|----------------------|
| EKS Cluster           | Control plane   | ~$72                 |
| EC2 Nodes (×2)        | t3.medium       | ~$60                 |
| DocumentDB            | db.t3.medium ×1 | ~$50                 |
| NAT Gateway           | Data transfer   | ~$32                 |
| ECR                   | Storage         | ~$2                  |
| NLB                   | Load balancer   | ~$18                 |
| **Total**             |                 | **~$234/month**      |

> Scale down to 1 node + db.t3.small for staging to cut costs to ~$120/month.

---

## Teardown (⚠️ destroys everything)

```bash
cd terraform-aws

# Remove Kubernetes resources first (prevents LB from blocking VPC deletion)
kubectl delete -f k8s/ --recursive
kubectl delete namespace eventflow

# Then destroy all AWS infrastructure
terraform destroy
```
