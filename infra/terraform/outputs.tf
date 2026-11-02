output "public_ip" {
  description = "Elastic IP of the VM."
  value       = aws_eip.vm.public_ip
}

output "instance_id" {
  description = "EC2 instance ID, used with aws ec2 start-instances / stop-instances."
  value       = aws_instance.vm.id
}

output "ssh_config" {
  description = "Block to paste into ~/.ssh/config."
  value       = <<-EOT
    Host triagelens
      HostName ${aws_eip.vm.public_ip}
      User ubuntu
      IdentityFile ~/.ssh/triagelens
      ServerAliveInterval 30
  EOT
}
