variable "region" {
  description = "AWS region for the VM."
  type        = string
  default     = "us-east-1"
}

variable "aws_profile" {
  description = "AWS CLI profile Terraform uses for credentials."
  type        = string
  default     = "default"
}

variable "instance_type" {
  description = "EC2 instance type. Needs about 8 GB RAM for the Docker Compose stack."
  type        = string
  default     = "t3.large"
}

variable "disk_gb" {
  description = "Root volume size in GB."
  type        = number
  default     = 30
}

variable "my_ip_cidr" {
  description = "Your public IP in CIDR form, e.g. 203.0.113.4/32. Only this address can SSH in."
  type        = string

  validation {
    condition     = can(cidrhost(var.my_ip_cidr, 0))
    error_message = "my_ip_cidr must be a valid CIDR block such as 203.0.113.4/32."
  }
}

variable "public_key_path" {
  description = "Path to the SSH public key uploaded as the EC2 key pair."
  type        = string
  default     = "~/.ssh/triagelens.pub"
}

variable "budget_limit_usd" {
  description = "Monthly AWS cost budget in USD."
  type        = number
  default     = 30
}

variable "budget_email" {
  description = "Email address that receives budget alerts."
  type        = string
}
