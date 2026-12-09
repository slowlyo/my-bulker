package service

import (
	"log"
	"my-bulker/internal/model"
	"my-bulker/internal/pkg/database"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
)

type SimpleSchedulerService struct {
	db              *gorm.DB
	instanceService *InstanceService
	ticker          *time.Ticker
	quit            chan struct{}
}

func NewSimpleSchedulerService() *SimpleSchedulerService {
	db := database.GetDB()
	return &SimpleSchedulerService{
		db:              db,
		instanceService: NewInstanceService(),
		quit:            make(chan struct{}),
	}
}

func (s *SimpleSchedulerService) Start() {
	s.ticker = time.NewTicker(1 * time.Minute)
	go func() {
		for {
			select {
			case <-s.ticker.C:
				s.runScheduledSyncs()
			case <-s.quit:
				s.ticker.Stop()
				return
			}
		}
	}()
}

func (s *SimpleSchedulerService) Stop() {
	close(s.quit)
}

func (s *SimpleSchedulerService) runScheduledSyncs() {
	s.syncInstances()
}

// autoSyncInterval 读取系统级自动同步间隔（分钟），0 表示关闭
func (s *SimpleSchedulerService) autoSyncInterval() int {
	value, err := NewConfigService().GetConfig("auto_sync_interval")
	if err != nil {
		return 0
	}
	interval, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || interval < 0 {
		return 0
	}
	return interval
}

func (s *SimpleSchedulerService) syncInstances() {
	interval := s.autoSyncInterval()
	if interval <= 0 {
		return
	}

	var instances []model.Instance
	if err := s.db.Find(&instances).Error; err != nil {
		log.Printf("ERROR: Failed to get instances for scheduled sync: %v", err)
		return
	}

	now := time.Now()
	for _, instance := range instances {
		// 上次同步时间未超过间隔时跳过
		if instance.LastSyncAt != nil &&
			instance.LastSyncAt.Add(time.Duration(interval)*time.Minute).After(now) {
			continue
		}
		go func(inst model.Instance) {
			err := s.instanceService.SyncDatabases([]uint{inst.ID})
			if err != nil {
				log.Printf("ERROR: Scheduled sync failed for instance %s: %v", inst.Name, err)
			}
			syncedAt := time.Now()
			updateData := map[string]interface{}{"last_sync_at": &syncedAt}
			if err := s.db.Model(&model.Instance{}).Where("id = ?", inst.ID).Updates(updateData).Error; err != nil {
				log.Printf("ERROR: Failed to update last_sync_at for instance '%s' (ID: %d): %v", inst.Name, inst.ID, err)
			}
		}(instance)
	}
}
