#!/bin/bash
# CPU de EC2 y RDS + conexiones de RDS por minuto desde CloudWatch. Uso: metricas.sh INICIO_ISO FIN_ISO
I=$1; F=$2
q() { aws cloudwatch get-metric-statistics --namespace $1 --metric-name $2 --dimensions Name=$3,Value=$4 --start-time $I --end-time $F --period 60 --statistics Maximum Average --query 'sort_by(Datapoints,&Timestamp)[].[Timestamp,Average,Maximum]' --output text; }
echo "# EC2 CPUUtilization"; q AWS/EC2 CPUUtilization InstanceId i-0993b5e27968f8f26
echo "# RDS CPUUtilization"; q AWS/RDS CPUUtilization DBInstanceIdentifier dictasalud-db
echo "# RDS DatabaseConnections"; q AWS/RDS DatabaseConnections DBInstanceIdentifier dictasalud-db
echo "# RDS FreeableMemory"; q AWS/RDS FreeableMemory DBInstanceIdentifier dictasalud-db
echo "# RDS ReadIOPS"; q AWS/RDS WriteIOPS DBInstanceIdentifier dictasalud-db
